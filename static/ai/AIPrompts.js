export default {
  Comment: 'Do not use comments',
  test: [
    'Add unit test to public functions if they can be test without importing other files, and wrap test code in a global if block if(globalThis.test){ // write unit test here }',
    "Benchmark code that's a potential performance bottleneck",
    'Include test coverage for boundary conditions',
  ],
  comment: [
    'Add comments clever or obscure code',
    'Add type annotations to public members',
    'Add functional comments to files and public members',
  ],
}
