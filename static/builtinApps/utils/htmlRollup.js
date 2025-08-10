export async function htmlRollup(htmlString, getFileContentByLinkUrl) {
  const parser = new DOMParser()
  const doc = parser.parseFromString(htmlString, 'text/html')

  const promises = []

  // --- Process external <link rel="stylesheet"> tags ---
  const styleLinks = doc.querySelectorAll('link[rel="stylesheet"][href]')
  styleLinks.forEach((linkEl) => {
    // Use getAttribute('href') to get the raw, un-resolved path/URL
    const rawHref = linkEl.getAttribute('href')
    if (rawHref) {
      const promise = getFileContentByLinkUrl(rawHref)
        .then((content) => {
          if (content !== null && content !== undefined) {
            // If content is found, replace the link tag with an inline style tag
            const styleTag = doc.createElement('style')
            styleTag.textContent = content
            linkEl.replaceWith(styleTag)
          }
          // If content is null/undefined, the original linkEl remains in the DOM
        })
        .catch((error) => {
          console.error(`Error fetching CSS from ${rawHref}:`, error)
          // Keep the original link tag if there's an error fetching
        })
      promises.push(promise)
    }
  })

  // --- Process external <script src="..."> tags ---
  const scriptLinks = doc.querySelectorAll('script[src]')
  scriptLinks.forEach((scriptEl) => {
    // Use getAttribute('src') to get the raw, un-resolved path/URL
    const rawSrc = scriptEl.getAttribute('src')
    if (rawSrc) {
      const promise = getFileContentByLinkUrl(rawSrc)
        .then((content) => {
          if (content !== null && content !== undefined) {
            // If content is found, replace the script tag with an inline script tag
            const inlineScriptTag = doc.createElement('script')
            inlineScriptTag.textContent = content
            inlineScriptTag.type = scriptEl.type
            scriptEl.replaceWith(inlineScriptTag)
          }
          // If content is null/undefined, the original scriptEl remains in the DOM
        })
        .catch((error) => {
          console.error(`Error fetching JS from ${rawSrc}:`, error)
          // Keep the original script tag if there's an error fetching
        })
      promises.push(promise)
    }
  })

  // Wait for all content fetching and DOM manipulations to complete
  await Promise.all(promises)

  // Serialize the modified Document object back to an HTML string
  return doc.documentElement.outerHTML
}

export default htmlRollup
