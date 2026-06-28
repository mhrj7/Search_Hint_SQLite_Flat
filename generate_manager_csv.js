const fs = require('fs');
const csv = require('csv-parser');

const results = [];
let lid = 1;

fs.createReadStream('indian_cities.csv')
  .pipe(csv())
  .on('data', (data) => {
    const location = data['Location'] || '';
    const state = data['State'] || '';
    const aliasesStr = data['Aliases'] || '';
    
    if (location) {
        results.push(`${lid},"${location}","${state}"`);
        if (aliasesStr) {
            const aliases = aliasesStr.split(',').map(a => a.trim().replace(/^"|"$/g, ''));
            for (const alias of aliases) {
                if (alias) {
                    results.push(`${lid},"${alias}","${state}"`);
                }
            }
        }
        lid++;
    }
  })
  .on('end', () => {
    results.unshift('L_id,City,State');
    fs.writeFileSync('manager_cities.csv', results.join('\n'));
    console.log('Successfully generated manager_cities.csv with ' + (results.length - 1) + ' rows.');
  });
