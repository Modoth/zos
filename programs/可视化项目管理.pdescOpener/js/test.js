import * as Model from './model.js';

if (globalThis.test) {
  globalThis.test.run = async () => {
    console.log('Running tests...');
    const assert = (condition, message) => {
      if (!condition) {
        throw new Error(`Assertion failed: ${message}`);
      }
    };

    // Test 1: Model creation
    console.log('Test: Model creation');
    const project = new Model.Project({ name: 'Test Project' });
    assert(project.name === 'Test Project', 'Project should have correct name.');
    assert(project instanceof Model.Project, 'Should be an instance of Project.');

    // Test 2: Adding items
    console.log('Test: Adding items');
    const file = new Model.File({ name: 'app.js' });
    project.addFile(file);
    assert(project.files.length === 1, 'Project should have 1 file.');
    assert(project.files[0] === file, 'The added file should be correct.');

    const func = new Model.FunctionDefinition({ name: 'myFunc' });
    file.addDefinition(func);
    assert(file.definitions.length === 1, 'File should have 1 definition.');

    // Test 3: Renaming
    console.log('Test: Renaming');
    let renameEventFired = false;
    project.on('change', (e) => {
      if (e.type === 'rename') renameEventFired = true;
    });
    project.rename('My Renamed Project');
    assert(project.name === 'My Renamed Project', 'Project should be renamed.');
    assert(renameEventFired, 'Rename event should fire.');

    // Test 4: Removal
    console.log('Test: Removal');
    project.removeFile(file);
    assert(project.files.length === 0, 'File should be removed from project.');

    // Test 5: Serialization & Deserialization
    console.log('Test: JSON Serialization/Deserialization');
    const p = new Model.Project({ name: 'P1' });
    const d = new Model.Directory({ name: 'D1' });
    const f = new Model.File({ name: 'F1' });
    const c = new Model.ClassDefinition({ name: 'C1' });
    f.addDefinition(c);
    d.addFile(f);
    p.addFile(d);

    const json = p.toJSON();
    const restoredProject = Model.fromJSON(json);

    assert(restoredProject.name === 'P1', 'Restored project name is incorrect.');
    assert(restoredProject.files.length === 1, 'Restored project should have 1 child.');
    assert(restoredProject.files[0].name === 'D1', 'Restored directory name is incorrect.');
    assert(restoredProject.files[0].files[0].name === 'F1', 'Restored file name is incorrect.');
    assert(restoredProject.files[0].files[0].definitions[0].name === 'C1', 'Restored class name is incorrect.');
    assert(restoredProject.files[0].files[0].definitions[0] instanceof Model.ClassDefinition, 'Restored item should be ClassDefinition instance.');

    console.log('All tests passed!');
  };
}