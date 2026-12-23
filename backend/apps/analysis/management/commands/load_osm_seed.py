"""
Load a prepared OpenStreetMap extract into the analysis tables.

    python manage.py load_osm_seed [path] [--force]

The file is gzipped JSON lines: a header object, then one
[osm_id, category, name, lat, lon, tags] array per feature. Loading the same
extract twice does nothing, so this is safe to run on every deploy.
"""

import gzip
import json
from itertools import islice
from pathlib import Path

from django.conf import settings
from django.contrib.gis.geos import Point
from django.core.management.base import BaseCommand
from django.db import transaction

from apps.analysis.models import OsmCoverage, OsmFeature

DEFAULT = Path(settings.BASE_DIR) / "data" / "seed" / "ahmedabad.jsonl.gz"


class Command(BaseCommand):
    help = "Load an OpenStreetMap extract used for local (offline) analysis."

    def add_arguments(self, parser):
        parser.add_argument("path", nargs="?", default=str(DEFAULT))
        parser.add_argument("--force", action="store_true", help="Reload even if already up to date.")

    def handle(self, *args, path, force, **options):
        with gzip.open(path, "rt", encoding="utf-8") as fh:
            head = json.loads(next(fh))
            box = {k: head[k] for k in ("south", "west", "north", "east")}
            current = OsmCoverage.objects.filter(
                name=head["name"], data_date=head["data_date"], feature_count=head["count"], **box)
            if current.exists() and not force:
                self.stdout.write(f"{head['name']}: already up to date ({head['data_date']}).")
                return

            rows = (OsmFeature(osm_id=r[0], category=r[1], name=r[2], lat=r[3], lon=r[4],
                               point=Point(r[4], r[3], srid=4326), tags=r[5]) for r in map(json.loads, fh))
            # One transaction: readers see the old data until the new data is complete.
            with transaction.atomic():
                old = OsmCoverage.objects.filter(name=head["name"]).first()
                for b in filter(None, [box, old and {k: getattr(old, k) for k in box}]):
                    OsmFeature.objects.filter(
                        lat__range=(b["south"], b["north"]), lon__range=(b["west"], b["east"])).delete()
                total = 0
                while batch := list(islice(rows, 4000)):
                    OsmFeature.objects.bulk_create(batch, ignore_conflicts=True)
                    total += len(batch)
                if total != head["count"]:
                    raise ValueError(f"Expected {head['count']} features but the file holds {total}.")
                OsmCoverage.objects.update_or_create(
                    name=head["name"],
                    defaults={**box, "feature_count": total, "data_date": head["data_date"]})
        self.stdout.write(self.style.SUCCESS(f"{head['name']}: loaded {total} features."))
