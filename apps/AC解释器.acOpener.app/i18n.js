export default (() => {
  const defaultSourceCode = `// AC Language Feature Showcase\n\n// Struct definition\nstruct Node {\n  int id;\n  int value;\n};\n\n// Function returning void\nvoid printTest(int test_id) {\n    putInt(1000 + test_id);\n    putInt(12345);\n    return; // Optional return in void function\n}\n\n// Function definition with array parameter syntax\nint sumArray(int arr[], int size) {\n  int sum = 0;\n  int i = 0;\n  for (i = 0; i < size; i = i + 1) {\n    sum = sum + arr[i]; // Pointer treated as array\n  }\n  return sum;\n}\n\n// Helper to swap two elements in an array by pointer\nint swap(int* a, int* b) {\n    int t = *a;\n    *a = *b;\n    *b = t;\n    return 0;\n}\n\n// Partition function for quicksort using array parameter syntax\nint partition(int arr[], int low, int high) {\n    int pivot = arr[high]; // pivot is value at high index\n    int i = low - 1;\n    int j;\n    for (j = low; j < high; j = j + 1) {\n        if (arr[j] < pivot) {\n            i = i + 1;\n            swap(arr + i, arr + j);\n        }\n    }\n    swap(arr + i + 1, arr + high);\n    return i + 1;\n}\n\n// Main recursive quicksort function using array parameter syntax\nvoid quicksort(int arr[], int low, int high) {\n    if (low < high) {\n        int pi = partition(arr, low, high);\n        quicksort(arr, low, pi - 1);\n        quicksort(arr, pi + 1, high);\n    }\n}\n\n// Example function to be pointed to\nint add(int a, int b) {\n    return a + b;\n}\n\nint main() {\n  // Test 1: Bitwise operations\n  putInt(1001); // Marker for test 1\n  int a = 60;  // 0011 1100\n  int b = 13;  // 0000 1101\n  putInt(a & b); // 12 -> 0000 1100\n  putInt(a | b); // 61 -> 0011 1101\n  putInt(a ^ b); // 49 -> 0011 0001\n  putInt(~a);    // -61\n  putInt(a << 2); // 240 -> 1111 0000\n  putInt(a >> 2); // 15  -> 0000 1111\n\n  // Test 2: Structs, pointers, and dynamic allocation\n  putInt(1002); // Marker for test 2\n  struct Node* p_node = malloc(sizeof(struct Node));\n  p_node->id = getInt();\n  p_node->value = getInt();\n  putInt(p_node->id);\n  putInt(p_node->value);\n  free(p_node);\n\n  // Test 3: Dynamic Arrays and function calls\n  putInt(1003); // Marker for test 3\n  int array_size = 5;\n  int* my_array = malloc(array_size * sizeof(int));\n  int i;\n  for (i = 0; i < array_size; i = i + 1) {\n    my_array[i] = getInt();\n  }\n  int total = sumArray(my_array, array_size);\n  putInt(total);\n  free(my_array);\n  \n  // Test 4: break and continue\n  putInt(1004);\n  int sum_odd = 0;\n  for (i = 0; i < 10; i = i + 1) {\n    int val = getInt();\n    if (val == 999) { // Sentinel value to break loop\n        break;\n    }\n    if (val % 2 == 0) { // Skip even numbers\n        continue;\n    }\n    sum_odd = sum_odd + val;\n  }\n  putInt(sum_odd);\n\n  // Test 5: Quicksort with dynamic array\n  putInt(1005);\n  int q_size = 7;\n  int* q_array = malloc(q_size * sizeof(int));\n  int k;\n  for (k = 0; k < q_size; k = k + 1) {\n    q_array[k] = getInt();\n  }\n  quicksort(q_array, 0, q_size - 1);\n  for (k = 0; k < q_size; k = k + 1) {\n    putInt(q_array[k]);\n  }\n  free(q_array);\n  \n  // Test 6: Array literal declaration (size inferred)\n  putInt(1006);\n  int literal_arr[] = {88, 77, 66};\n  putInt(literal_arr[0]);\n  putInt(literal_arr[1]);\n  putInt(sumArray(literal_arr, 3)); // Pass literal array to function\n\n  // Test 7: sizeof operator on arrays and pointers\n  putInt(1007);\n  putInt(sizeof(literal_arr)); // Should be 3 * 4 = 12\n  int* p = literal_arr;\n  putInt(sizeof(p));           // Should be 4 (pointer size)\n  putInt(sizeof(struct Node)); // Should be 2 * 4 = 8\n\n  // Test 8: Sized Array Declaration\n  putInt(1008);\n  int sized_arr[5];\n  sized_arr[0] = 11;\n  sized_arr[4] = 55;\n  putInt(sized_arr[0]);      // Should be 11\n  putInt(sized_arr[1]);      // Should be 0 (zero-initialized)\n  putInt(sized_arr[4]);      // Should be 55\n  putInt(sizeof(sized_arr)); // Should be 5 * 4 = 20\n\n  // Test 9: Function Pointers\n  putInt(1009);\n  int (*op)(int, int);\n  op = &add;\n  putInt(op(40, 2));\n\n  // Test 10: Increment and Decrement Operators\n  putInt(1010);\n  int x = 5;\n  int y = 10;\n  putInt(x++); // outputs 5, x becomes 6\n  putInt(x);   // outputs 6\n  putInt(++y); // outputs 11, y becomes 11\n  putInt(y);   // outputs 11\n  int z = x++; // z = 6, x becomes 7\n  putInt(z);   // outputs 6\n  putInt(x);   // outputs 7\n  int w = --y; // w = 10, y becomes 10\n  putInt(w);   // outputs 10\n  putInt(y);   // outputs 10\n\n  // Test 11: Void function call\n  printTest(11);\n\n  // Test 12: Bitmap Drawing\n  // Draws a 20x8 gradient on a bitmap view.\n  // Each pixel is an integer with RGBA format: 0xAABBGGRR\n  putInt(1012);\n  int bmp_w = 20;\n  int bmp_h = 8;\n  int* bmp_mem = malloc(bmp_w * bmp_h * sizeof(int));\n\n  int x_bmp = 0;\n  int y_bmp = 0;\n  for (y_bmp = 0; y_bmp < bmp_h; y_bmp = y_bmp + 1) {\n    for (x_bmp = 0; x_bmp < bmp_w; x_bmp = x_bmp + 1) {\n      int r = (x_bmp * 255) / (bmp_w - 1);\n      int g = (y_bmp * 255) / (bmp_h - 1);\n      int b = 255 - r;\n      int a = 255; // Opaque\n      \n      int pixel_color = (a << 24) | (b << 16) | (g << 8) | r;\n      bmp_mem[y_bmp * bmp_w + x_bmp] = pixel_color;\n    }\n  }\n  // After running, add a Bitmap view with start address from malloc (e.g. 0x20),\n  // width 20, and height 8 to see the image.\n  free(bmp_mem);\n\n  return 0;\n}\n`

  const translations = {
    'zh-CN': {
      title: 'AC 语言解释器',
      'source-code': '源代码',
      'input-data': '输入数据',
      'expect-data': '期望输出',
      'debugger-title': '调试器',
      'output-console': '输出',
      'memory-size': '内存大小 (字节):',
      'stack-size': '栈大小 (字节):',
      'memory-view': '内存视图',
      'auto-view-title': '自动内存视图',
      'add-view': '添加视图',
      build: '构建',
      interpret: '解释',
      run: '运行',
      'run-js': '运行JS',
      'run-wasm': '运行WASM',
      pause: '暂停',
      resume: '恢复',
      continue: '继续',
      stop: '停止',
      save: '保存',
      'source.ac': '源码',
      'input.dat': '输入',
      'step-over': '步过',
      'step-into': '步入',
      'step-out': '步出',
      'error-prefix': '错误: ',
      'success-prefix': '成功: ',
      'saved-success': '文件已保存。',
      'run-result': '执行结果:',
      'execution-time': '总耗时: {0} 毫秒',
      'result-match': '输出与期望结果匹配。',
      'result-mismatch': '输出与期望结果不匹配。',
      'result-expected': '期望',
      'result-actual': '实际',
      'result-length-mismatch': '长度不匹配 (期望: {0}, 实际: {1})',
      'empty-file-template': defaultSourceCode,
      output: '输出',
      memory: '内存',
      'statistics-title': '统计信息',
      'stats-mem-reads': '读取',
      'stats-mem-writes': '写入',
      'stats-mem-total': '访问',
      'stats-max-stack': '栈',
      'stats-max-heap': '堆',
      'stats-loop-iterations': '循环迭代',
      'stats-total-calls': '用户函数',
      'stats-basic-ops-total': '基本操作',
      'add-view-title': '添加新内存视图',
      'add-view-start-addr': '起始地址 (十六进制):',
      'add-view-pointer-addr': '指针地址 (十六进制):',
      'add-view-size': '大小 (字节):',
      'add-view-width': '宽度 (像素):',
      'add-view-height': '高度 (像素):',
      'add-view-type': '视图类型:',
      'add-view-type-grid': '网格',
      'add-view-type-pie': '饼图',
      'add-view-type-bar': '条形图',
      'add-view-type-hist': '直方图',
      'add-view-type-list': '列表',
      'add-view-type-listplot': '散点图',
      'add-view-type-struct': '结构体',
      'add-view-type-heap': '堆',
      'add-view-type-bitmap': '位图',
      'add-view-struct-type': '结构体类型名:',
      'add-view-submit': '添加',
      'dbg-local-scope': '本地作用域',
      'dbg-outer-scope': '外部作用域 {0}',
      'dbg-null-value': '空指针',
      'dbg-unknown-func': '未知函数',
      'view-config-delay': '延迟 (毫秒):',
      'view-config-watch-read': '监视读取',
      'view-config-watch-write': '监视写入',
      'view-config-break': '访问时中断',
      'view-config-format': '格式:',
      'lplot-x-axis': '地址',
      'lplot-y-axis': '值',
      'lplot-tooltip': '地址: {0}, 值: {1}',
      'err-no-interpreter-for-mem': '解释器不可用，无法修改内存。',
      'err-mem-modify-failed': '修改内存失败: {0}',
      'err-incomplete-view-opts': '加载时提供了不完整的视图选项: {0}',
      'err-unknown-view-type': '未知的视图类型: {0}',
      'err-invalid-view-addr-size': '无效的起始地址或大小。',
      'err-invalid-bitmap-dims': '位图视图的宽度和高度必须是正数。',
      'err-fs-readonly': '文件系统是只读的。',
    },
    en: {
      title: 'AC Language Interpreter',
      'source-code': 'Source Code',
      'input-data': 'Input Data',
      'expect-data': 'Expect Data',
      'debugger-title': 'Debugger',
      'output-console': 'Output Console',
      'memory-size': 'Memory Size (bytes):',
      'stack-size': 'Stack Size (bytes):',
      'memory-view': 'Memory View',
      'auto-view-title': 'Auto Memory View',
      'add-view': 'Add View',
      build: 'Build',
      interpret: 'Interpret',
      run: 'Run',
      'run-js': 'Run JS',
      'run-wasm': 'Run WASM',
      pause: 'Pause',
      resume: 'Resume',
      continue: 'Continue',
      stop: 'Stop',
      save: 'Save',
      'source.ac': 'Source',
      'input.dat': 'Input',
      'step-over': 'Step Over',
      'step-into': 'Step Into',
      'step-out': 'Step Out',
      'error-prefix': 'Error: ',
      'success-prefix': 'Success: ',
      'saved-success': 'File saved successfully.',
      'run-result': 'Run result:',
      'execution-time': 'Total time: {0} ms',
      'result-match': 'Output matches expected result.',
      'result-mismatch': 'Output does not match expected result.',
      'result-expected': 'Expected',
      'result-actual': 'Actual',
      'result-length-mismatch': 'Length mismatch (Expected: {0}, Actual: {1})',
      'empty-file-template': defaultSourceCode,
      output: 'Output',
      memory: 'Memory',
      'statistics-title': 'Statistics',
      'stats-mem-reads': 'Mem Reads',
      'stats-mem-writes': 'Mem Writes',
      'stats-mem-total': 'Total Access',
      'stats-max-stack': 'Max Stack (bytes)',
      'stats-max-heap': 'Max Heap (bytes)',
      'stats-loop-iterations': 'Loop Iterations',
      'stats-total-calls': 'User Func Calls',
      'stats-basic-ops-total': 'Total Basic Ops',
      'add-view-title': 'Add New Memory View',
      'add-view-start-addr': 'Start Address (Hex):',
      'add-view-pointer-addr': 'Pointer Address (Hex):',
      'add-view-size': 'Size (Bytes):',
      'add-view-width': 'Width (px):',
      'add-view-height': 'Height (px):',
      'add-view-type': 'View Type:',
      'add-view-type-grid': 'Grid',
      'add-view-type-pie': 'Pie Chart',
      'add-view-type-bar': 'Bar Chart',
      'add-view-type-hist': 'Histogram',
      'add-view-type-list': 'List',
      'add-view-type-listplot': 'List Plot',
      'add-view-type-struct': 'Structure',
      'add-view-type-heap': 'Heap',
      'add-view-type-bitmap': 'Bitmap',
      'add-view-struct-type': 'Struct Type Name:',
      'add-view-submit': 'Add',
      'dbg-local-scope': 'Local Scope',
      'dbg-outer-scope': 'Outer Scope {0}',
      'dbg-null-value': 'NULL',
      'dbg-unknown-func': 'unknown',
      'view-config-delay': 'Delay (ms):',
      'view-config-watch-read': 'Watch Read',
      'view-config-watch-write': 'Watch Write',
      'view-config-break': 'Break on Access',
      'view-config-format': 'Format:',
      'lplot-x-axis': 'Address',
      'lplot-y-axis': 'Value',
      'lplot-tooltip': 'Addr: {0}, Val: {1}',
      'err-no-interpreter-for-mem':
        'Interpreter not available for memory modification.',
      'err-mem-modify-failed': 'Failed to modify memory: {0}',
      'err-incomplete-view-opts':
        'Incomplete view options provided during load: {0}',
      'err-unknown-view-type': 'Unknown view type: {0}',
      'err-invalid-view-addr-size': 'Invalid start address or size.',
      'err-invalid-bitmap-dims':
        'Bitmap width and height must be positive numbers.',
      'err-fs-readonly': 'File system is read-only.',
    },
  }

  let currentLang = 'zh-CN'

  function setLanguage(lang) {
    currentLang = translations[lang] ? lang : 'en'
    translatePage()
  }

  function translatePage() {
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n')
      const translation = get(key)
      if (translation !== key) {
        el.textContent = translation
      }
    })
    document.title = get('title')
  }

  function get(key, ...args) {
    let translation =
      (translations[currentLang] && translations[currentLang][key]) || key
    if (args.length > 0) {
      args.forEach((arg, index) => {
        // FIX: This creates a regex like /\{0\}/g to match placeholders like {0}.
        // The previous version created an invalid regular expression.
        const placeholder = new RegExp('\\{' + index + '\\}', 'g')
        translation = translation.replace(placeholder, arg)
      })
    }
    return translation
  }

  // FIX: This code runs on script load and must be robust.
  // The original code would throw an error if `navigator` is not defined,
  // preventing the `i18n` object from being created.
  try {
    const userLang = navigator.language || navigator.userLanguage
    if (userLang && userLang.startsWith('en')) {
      currentLang = 'en'
    }
  } catch (e) {
    // In some environments, navigator is not defined. We can safely ignore
    // this and fall back to the default language.
  }

  return {
    setLanguage,
    translatePage,
    get,
  }
})()
