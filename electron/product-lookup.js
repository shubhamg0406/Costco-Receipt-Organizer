function productQuery(domain, itemNumber, name) {
  const description = String(name || "")
    .replace(/\$\s*\d+(?:\.\d+)?/g, " ")
    .replace(/\b[CLPHD]\d+(?:[A-Z]\d+)*\b/gi, " ")
    .replace(/\b\d+T\d+H\b/gi, " ")
    .replace(/\s+/g, " ").trim();
  return `${domain} Item ${itemNumber} ${description}`.replace(/\s+/g, " ").trim();
}

function googleCostcoResultScript(domain, itemNumber = "") {
  return `(() => {
    const expectedDomain = ${JSON.stringify(String(domain || "Costco.ca").toLowerCase())};
    const itemNumber = ${JSON.stringify(String(itemNumber))};
    const normalizeHref = rawHref => {
      try {
        const parsed = new URL(rawHref, location.href);
        if (parsed.hostname.endsWith('google.com') && parsed.pathname === '/url') {
          return parsed.searchParams.get('q') || parsed.searchParams.get('url') || '';
        }
        return parsed.href;
      } catch { return ''; }
    };
    const nearbyImage = anchor => {
      let node = anchor;
      for (let depth = 0; node && depth < 3; depth += 1, node = node.parentElement) {
        const image = [...node.querySelectorAll('img')].find(candidate => /^https?:/i.test(candidate.currentSrc || candidate.src || '') && candidate.width >= 60 && candidate.height >= 45);
        if (image) return image.currentSrc || image.src || '';
      }
      return '';
    };
    for (const anchor of document.querySelectorAll('a[href]')) {
      const url = normalizeHref(anchor.href);
      if (!url) continue;
      try {
        const parsed = new URL(url);
        const hostname = parsed.hostname.toLowerCase();
        const domainMatches = hostname === expectedDomain || hostname.endsWith('.' + expectedDomain);
        const excluded = parsed.pathname === '/' || /\\/(?:search|category|warehouse-locations?)(?:\\/|$)/i.test(parsed.pathname);
        const fanSource = hostname === 'cocoeast.ca' || hostname === 'cocowest.ca';
        const productPath = /\\/p\\/|\\/products?\\/|\\.product\\./i.test(parsed.pathname);
        if (excluded || (!domainMatches && !(itemNumber && fanSource))) continue;
        if (itemNumber && domainMatches && !productPath) continue;
        const title = String(anchor.querySelector('h3')?.textContent || anchor.textContent || '').replace(/\\s+/g, ' ').trim();
        if (!title) continue;
        if (itemNumber) {
          const context = anchor.parentElement?.textContent || title;
          const digits = itemNumber.replace(/[^0-9]/g, '');
          if (!digits || !new RegExp('(^|[^0-9])' + digits + '([^0-9]|$)').test(title + ' ' + parsed.href + ' ' + context)) continue;
        }
        return { title, url: parsed.href, imageUrl: nearbyImage(anchor), source: domainMatches ? 'Costco listing' : hostname + ' · exact item number' };
      } catch {}
    }
    return null;
  })()`;
}


module.exports = { googleCostcoResultScript, productQuery };
