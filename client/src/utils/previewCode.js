// Preview codes ignore letter case on the client and on the server.
// Trim the input and make it lowercase before sending or comparing it.
export function normalizePreviewCode(code) {
  return String(code ?? '').trim().toLowerCase();
}
