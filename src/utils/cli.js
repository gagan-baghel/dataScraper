function parseCliArgs(argv) {
  return argv.reduce((accumulator, argument) => {
    if (!argument.startsWith('--')) {
      return accumulator;
    }

    const [key, rawValue] = argument.slice(2).split('=');
    accumulator[key] = rawValue === undefined ? true : rawValue;
    return accumulator;
  }, {});
}

module.exports = {
  parseCliArgs,
};
