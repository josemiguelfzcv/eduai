// The UI tests draw components to strings, outside Next. A stylesheet a component imports has nothing to style
// there, and Node cannot read one: importing one gives an empty module. Loaded before the tests (package.json).
require.extensions['.css'] = (module) => {
  module.exports = {}
}
