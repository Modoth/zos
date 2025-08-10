export default [
  '',
  `Write a web application leveraging modern HTML, CSS, and JavaScript features in modular files.
Design and optimize the code for brevity and high performance. Implement a Test-Driven Development (TDD) methodology, a modular design, and the MVVM pattern. Ensure test code is wrapped in a global if (globalThis.test) block, and adhere strictly to Google's coding standards
The implementation must be vanilla, with no third-party libraries used and never use prompt, alert and confirm from window object. Any dependencies must be explicitly defined within the scope of the conversation. And integrate the application into the system by leveraging thoses system interfaces:
\`\`\`ts
$window:{registerMenus:(...menus:[{id:string, name: string, execute: ({ boundMenu})=>void}])=>Promise<void>} 
// the boundMenu.enabled property is used to indicate this menu item is currently running, for example, the is saving file , and when begin save, set enabled to true and when saved, set the enabled to false. 
$file:{
    path:()=>Promise<String>,
    read:()=>Promise<ArrayBuffer>,
    write:((content: any)=>Promise<void>)|undefined
}|undefined
\`\`\`
This application features a responsive design for a consistent user experience across desktop and mobile devices. It includes comprehensive internationalization (i18n) support, defaulting to zh-CN.
`,
]
