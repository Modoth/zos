/**
 * Merges a diff content into an original string.
 * This function applies a standard unified diff to an original text content.
 *
 * @param {string} original - The original string content.
 * @param {string} diffContent - The diff content in unified diff format.
 * @returns {string} The merged string content.
 * @throws {Error} if the diff content contains an invalid hunk header.
 */
export default function mergeDiff(original, diffContent) {
  // If there's no diff, return the original content.
  if (!diffContent) {
    return original
  }

  const originalLines = original.split('\n')
  const diffLines = diffContent.split('\n')

  const mergedLines = []
  let originalLineIndex = 0 // Tracks the current line in the originalLines array
  let diffLineIndex = 0 // Tracks the current line in the diffLines array

  // Skip header lines of the diff (e.g., --- a/file, +++ b/file)
  while (
    diffLineIndex < diffLines.length &&
    !diffLines[diffLineIndex].startsWith('@@')
  ) {
    diffLineIndex++
  }

  // Process each hunk in the diff
  while (diffLineIndex < diffLines.length) {
    const hunkHeader = diffLines[diffLineIndex]
    if (!hunkHeader.startsWith('@@')) {
      // End of hunks or empty lines between hunks
      diffLineIndex++
      continue
    }

    // Parse the hunk header to find the starting line in the original file
    const match = /@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(hunkHeader)
    if (!match) {
      throw new Error(`Invalid diff hunk header: ${hunkHeader}`)
    }

    const oldStartLine = parseInt(match[1], 10)

    // The starting line in the diff is 1-indexed, convert to 0-indexed
    const hunkStartOriginalIndex = oldStartLine - 1

    // Add lines from the original content that come before this hunk
    while (originalLineIndex < hunkStartOriginalIndex) {
      mergedLines.push(originalLines[originalLineIndex])
      originalLineIndex++
    }

    diffLineIndex++ // Move past the hunk header

    // Process the lines within the hunk
    while (
      diffLineIndex < diffLines.length &&
      !diffLines[diffLineIndex].startsWith('@@')
    ) {
      const diffLine = diffLines[diffLineIndex]
      if (diffLine.length === 0 && diffLineIndex === diffLines.length - 1) {
        // Handle potential trailing empty line from split()
        break
      }

      const operation = diffLine.charAt(0)
      const content = diffLine.substring(1)

      switch (operation) {
        case ' ': // Context line, present in both original and new
          mergedLines.push(content)
          originalLineIndex++
          break
        case '+': // Added line
          mergedLines.push(content)
          break
        case '-': // Removed line
          originalLineIndex++ // Skip this line in the original content
          break
        default:
          // This could be a line like '\\ No newline at end of file' which we can ignore,
          // or an empty line.
          break
      }
      diffLineIndex++
    }
  }

  // Add any remaining lines from the original content after the last hunk
  while (originalLineIndex < originalLines.length) {
    mergedLines.push(originalLines[originalLineIndex])
    originalLineIndex++
  }

  return mergedLines.join('\n')
}
