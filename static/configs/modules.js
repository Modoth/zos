export const imports = {
  sed: '/cdn/sed.js.org/assets/libs/gnu_sed.js',
  'socket.io': '/cdn/cdn.socket.io/4.8.1/socket.io.min.js',
  react: '/cdn/esm.sh/react@19.1.1/es2022/react.bundle.mjs',
  '/react@19.1.1/es2022/react.mjs':
    '/cdn/esm.sh/react@19.1.1/es2022/react.bundle.mjs',
  'react-dom/client':
    '/cdn/esm.sh/react-dom@19.1.1/es2022/client.bundle.mjs',
  'react-dom': '/cdn/esm.sh/react-dom@19.1.1/es2022/react-dom.bundle.mjs',
}
export default {
  openai: '/cdn/cdn.jsdelivr.net/npm/openai@5.8.2',
  '@codemirror': '/npm/@codemirror',
  ...imports,
}
