export default {
  // txtEditor: {
  //   socketArgs: () => ['tcp', '127.0.0.1', 8000],
  // },
  ai: {
    // domain: 'aistudio.google.com',
    // defaultModel: 'gemma-3n-e4b-it-mlx',
    server: window.location.origin + '/proxy/http://127.0.0.1:1234/v1/',
  },
  // ai: {
  //   domain: 'aistudio.google.com',
  // },
  // ai: {
  //   defaultModel: 'gemini-2.5-flash',
  //   server:
  //     window.location.origin +
  //     '/proxy/https://generativelanguage.googleapis.com/v1beta/openai/',
  //   apiKey: 'AIzaSyBCN3w82gdRRn-bHqscMEYR2wfgkPhNU1g',
  // },
}
