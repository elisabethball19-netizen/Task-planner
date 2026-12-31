/* For checks whose clock is in the weeks around Christmas and New Year but that aren't about holidays (S341): their little server hands out
   js/holidays.js with no holiday on at the start. Load it at the top: require('./no_holidays'). */
const fs = require('fs'); const { Readable } = require('stream');
const read = fs.createReadStream;
fs.createReadStream = (file, ...rest) => /[\\/]js[\\/]holidays\.js$/.test(String(file)) ? Readable.from([fs.readFileSync(file, 'utf8').replace(', first: !!first }', ', first: false }')]) : read(file, ...rest);
