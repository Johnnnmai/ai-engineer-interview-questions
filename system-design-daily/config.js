/* Site configuration. The only outbound link on the site is the CTA below. */
window.SDQ_CONFIG = {
  brand: 'Valenx',
  cta: {
    url: 'https://valenx.org/go/pass-y',
    text: 'Get the Interview Pass Pack',
    utm: { utm_source: 'system-design-daily', utm_medium: 'free-tool' }
  },
  pro: false,                                   // reserved flag: no paywall, everything is free
  canonicalBase: 'https://aie.valenx.org/system-design-daily/', // full page URL, matches canonical in index.html
  shareUrl: ''                                  // optional: appended on a new line to the copied result text
};
