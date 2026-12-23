"""Calls to the Groq API, with a fallback model and one overall time limit."""

import logging
import time

import groq
from django.conf import settings

logger = logging.getLogger(__name__)


class GroqService:
    @classmethod
    def generate_content(cls, prompt: str, timeout_sec: int = 40) -> str:
        """A JSON document written by the model."""
        return cls._complete(
            [
                {"role": "system", "content": "You are a careful retail location analyst. You reply with one valid "
                                              "JSON object and only use facts that you were given."},
                {"role": "user", "content": prompt},
            ],
            timeout_sec=timeout_sec, max_tokens=6000, temperature=0.2, json_mode=True)

    @classmethod
    def chat_completion(cls, messages: list[dict], system_prompt: str, timeout_sec: int = 25) -> str:
        """A conversational answer."""
        return cls._complete([{"role": "system", "content": system_prompt}, *messages],
                             timeout_sec=timeout_sec, max_tokens=2000, temperature=0.3)

    @staticmethod
    def _complete(messages, timeout_sec, max_tokens, temperature, json_mode=False) -> str:
        """
        Try the main model, then the fallback one. Raises RuntimeError if neither
        answers before ``timeout_sec``; the caller decides what to show instead.
        """
        if not settings.GROQ_API_KEY:
            raise RuntimeError("GROQ_API_KEY is not set")
        # The SDK's own retries would silently multiply the waiting time.
        client = groq.Groq(api_key=settings.GROQ_API_KEY, max_retries=0)
        deadline = time.monotonic() + timeout_sec
        last_error = "no model configured"

        for model in dict.fromkeys(filter(None, (settings.GROQ_MODEL, settings.GROQ_FALLBACK_MODEL))):
            left = deadline - time.monotonic()
            if left < 3:
                break
            options = {"response_format": {"type": "json_object"}} if json_mode else {}
            if "gpt-oss" in model:
                # Hidden reasoning counts against the token limit; unlimited, it
                # sometimes used all of it and returned an empty answer.
                options["reasoning_effort"] = "low"
            try:
                completion = client.chat.completions.create(
                    model=model, messages=messages, temperature=temperature,
                    max_completion_tokens=max_tokens, timeout=min(left, timeout_sec * 0.65), **options)
                content = (completion.choices[0].message.content or "").strip()
                if content:
                    return content
                last_error = f"empty answer ({completion.choices[0].finish_reason})"
            except groq.AuthenticationError:
                raise RuntimeError("Groq rejected the API key")
            except groq.APIStatusError as exc:
                last_error = f"HTTP {exc.status_code}"
            except groq.APIError as exc:
                last_error = type(exc).__name__
            logger.warning("Groq model %s failed: %s", model, last_error)
        raise RuntimeError(f"Groq did not answer: {last_error}")
