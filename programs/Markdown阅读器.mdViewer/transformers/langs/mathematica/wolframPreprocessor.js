/**
 * @file wolframPreprocessor.js
 * @author Gemini (Google's AI model)
 * @license
 * MIT License
 *
 * Copyright (c) 2025 Gemini (Google's AI model)
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

/**
 * Escapes a raw text string so it can be safely embedded as a string literal
 * within Wolfram Language code. This handles various special characters and newlines.
 *
 * @param {string} rawContent The raw text content from a file.
 * @returns {string} The escaped string content suitable for Wolfram Language.
 */
function _escapeForWolframStringLiteral(rawContent) {
    // The order of replacements is important to prevent re-escaping already escaped backslashes.
    return rawContent
        .replace(/\\/g, '\\\\') // Escape backslashes (`\`) -> `\\`
        .replace(/"/g, '\\"')   // Escape double quotes (`"`) -> `\"`
        .replace(/\n/g, '\\n')  // Escape newlines (`\n`) -> `\\n`
        .replace(/\r/g, '\\r')  // Escape carriage returns (`\r`) -> `\\r`
        .replace(/\t/g, '\\t')  // Escape tabs (`\t`) -> `\\t`
        .replace(/[\x08]/g, '\\b') // FIX: Escape backspace character (U+0008) -> `\\b`
        .replace(/\f/g, '\\f')  // Escape form feed (`\f`) -> `\\f`
        .replace(/\v/g, '\\v'); // Escape vertical tab (`\v`) -> `\\v`
}


/**
 * Preprocesses Wolfram Language code to replace specific `Import` calls
 * for external files (`Import["file://<url>", ...]`) with `ImportString`
 * calls containing the fetched content.
 *
 * This function uses a provided `fetchContentFn` to get the content,
 * making it flexible for various environments (browser `fetch`, Node.js `fs`, mocks).
 *
 * @param {string} wolframCode The Wolfram Language code string to preprocess.
 * @param {(url: string) => Promise<string>} fetchContentFn An asynchronous function that takes a URL string
 * and returns a Promise resolving to the text content of that URL.
 * @returns {Promise<string>} A promise that resolves to the preprocessed Wolfram Language code string.
 */
export async function preprocessWolframCodeForImports(wolframCode, fetchContentFn) {
    // This regex correctly handles `Import["file://URL"]` (no arguments)
    // and `Import["file://URL", "Format"]` (with arguments).
    // The `(?:,\s*(.*?))?` part makes the comma and subsequent arguments optional.
    // Group 1: Prefix before Import
    // Group 2: The URL itself
    // Group 3: Optional arguments (captured only if present)
    // Group 4: Suffix after Import
    const importRegex = /(.*?)Import\["file:\/\/(.+?)"(?:,\s*(.*?))?\](.*)/;

    const lines = wolframCode.split('\n');

    const processedLinesPromises = lines.map(async (line) => {
        const match = line.match(importRegex);

        if (match) {
            const prefix = match[1];
            const urlToFetch = match[2];
            const args = match[3]; // This will be `undefined` if no arguments were present
            const suffix = match[4];

            console.log(`Attempting to inline content from: ${urlToFetch}`);

            try {
                const fileContent = await fetchContentFn(urlToFetch);
                const escapedContent = _escapeForWolframStringLiteral(fileContent);

                // Conditionally add the comma and arguments if `args` is not undefined
                const argsPart = args ? `, ${args}` : '';

                return `${prefix}ImportString["${escapedContent}"${argsPart}]${suffix}`;

            } catch (error) {
                console.error(`ERROR: Failed to fetch and inline content from ${urlToFetch}:`, error.message);
                return `(* PREPROCESS_ERROR: Failed to fetch ${urlToFetch}: ${error.message} *)\n${line}`;
            }
        }
        return line;
    });

    const processedLines = await Promise.all(processedLinesPromises);
    return processedLines.join('\n');
}