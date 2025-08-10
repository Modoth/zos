export function htmlExtract(htmlString, { styleFile, scriptFile }) {
  // Create a DOMParser instance to parse the HTML string
  const parser = new DOMParser()
  // Parse the HTML string into a Document object
  const doc = parser.parseFromString(htmlString, 'text/html')

  let extractedStyle = ''
  let extractedScript = ''

  // --- Extract and remove <style> tags ---
  // Select all <style> elements in the parsed document
  const styleElements = doc.querySelectorAll('style')
  styleElements.forEach((styleEl) => {
    // Append the text content of each style tag to extractedStyle
    extractedStyle += styleEl.textContent + '\n'
    // Remove the original style tag from the document
    styleEl.remove()
  })

  // --- Extract and remove <script> tags ---
  // Select all <script> elements (both inline and external)
  const scriptElements = doc.querySelectorAll('script')
  let scriptType = undefined
  scriptElements.forEach((scriptEl) => {
    // Check if the script tag has a 'src' attribute.
    // If it does NOT have a 'src' attribute, it's an inline script.
    if (!scriptEl.hasAttribute('src')) {
      // Append the text content of this inline script tag to extractedScript
      extractedScript += scriptEl.textContent + '\n'
      // Remove the original inline script tag from the document
      scriptEl.remove()
      scriptType = scriptEl.type
    }
    // External script tags (with a 'src' attribute) are now preserved in the HTML.
  })

  // --- Insert new <link> for CSS if styles were extracted ---
  if (extractedStyle.trim().length > 0) {
    const linkTag = doc.createElement('link')
    linkTag.rel = 'stylesheet'
    linkTag.href = styleFile // Construct the CSS filename
    // Find the <head> element to append the link tag
    const head = doc.head || doc.querySelector('head')
    if (head) {
      head.appendChild(linkTag)
    } else {
      // Fallback if <head> is missing (unlikely for valid HTML)
      doc.documentElement.insertBefore(linkTag, doc.documentElement.firstChild)
    }
  }

  // --- Insert new <script> for JS if scripts were extracted ---
  // This new script tag will point to the external JS file containing the extracted inline scripts.
  if (extractedScript.trim().length > 0) {
    const scriptTag = doc.createElement('script')
    scriptTag.src = scriptFile // Construct the JS filename
    if (scriptType) {
      scriptTag.type = scriptType
    }
    // Find the <body> element to append the script tag
    const body = doc.body || doc.querySelector('body')
    if (body) {
      body.appendChild(scriptTag)
    } else {
      // Fallback if <body> is missing (unlikely for valid HTML)
      doc.documentElement.appendChild(scriptTag)
    }
  }

  // Serialize the modified Document object back to an HTML string
  // This will include the <html>, <head>, and <body> tags even if they were implicit
  const modifiedHtml = doc.documentElement.outerHTML

  return {
    html: modifiedHtml,
    script: extractedScript.trim(), // Trim leading/trailing whitespace
    style: extractedStyle.trim(), // Trim leading/trailing whitespace
  }
}

export default htmlExtract
