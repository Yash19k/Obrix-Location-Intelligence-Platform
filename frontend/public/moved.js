// The old address on Render sends visitors to the same page on the new site.
// A separate file, because the security policy does not allow inline scripts.
if (location.hostname === 'obrix-frontend.onrender.com') {
  location.replace('https://obrix-13-205-178-107.sslip.io' + location.pathname + location.search + location.hash)
}
