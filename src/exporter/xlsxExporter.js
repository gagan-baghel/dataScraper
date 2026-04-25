const ExcelJS = require('exceljs');
const { categorizeModel, formatAudCurrency } = require('./formatters');

const CATEGORY_FILL = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFD9EAF7' },
};

const DEAD_FILL = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFFFE0E0' },
};

function groupRecords(records) {
  return records.reduce((accumulator, record) => {
    const category = categorizeModel(record.model);
    if (!accumulator[category]) {
      accumulator[category] = [];
    }

    accumulator[category].push(record);
    return accumulator;
  }, {});
}

function orderCategories(categories) {
  const preferredOrder = ['iMac', 'iPad', 'iPhone', 'Apple Watch', 'MacBook', 'Other Apple Devices'];
  return [...categories].sort((left, right) => {
    const leftIndex = preferredOrder.indexOf(left);
    const rightIndex = preferredOrder.indexOf(right);
    const normalizedLeftIndex = leftIndex === -1 ? preferredOrder.length : leftIndex;
    const normalizedRightIndex = rightIndex === -1 ? preferredOrder.length : rightIndex;

    return normalizedLeftIndex - normalizedRightIndex || left.localeCompare(right);
  });
}

function styleCategoryRow(row, label) {
  row.getCell(1).value = label;
  row.getCell(1).font = { bold: true, size: 13 };
  row.getCell(1).fill = CATEGORY_FILL;
}

function styleHeaderRow(row) {
  row.font = { bold: true };
}

function styleDataRow(row, record) {
  if (record.condition === 'Dead') {
    row.eachCell((cell) => {
      cell.fill = DEAD_FILL;
    });
  }

  row.getCell(5).font = { color: { argb: 'FF0563C1' }, underline: true };
}

async function writeWorkbook(records, outputFile) {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Apple Devices');
  const grouped = groupRecords(records);
  const orderedCategories = orderCategories(Object.keys(grouped));

  worksheet.columns = [
    { header: 'Model', key: 'model', width: 44 },
    { header: 'Condition', key: 'condition', width: 16 },
    { header: 'Variant', key: 'variant', width: 44 },
    { header: 'Price', key: 'price', width: 14 },
    { header: 'URL', key: 'url', width: 70 },
  ];

  for (const category of orderedCategories) {
    const categoryRow = worksheet.addRow([category]);
    worksheet.mergeCells(`A${categoryRow.number}:E${categoryRow.number}`);
    styleCategoryRow(categoryRow, category);

    const headerRow = worksheet.addRow(['Model', 'Condition', 'Variant', 'Price', 'URL']);
    styleHeaderRow(headerRow);

    for (const record of grouped[category]) {
      const row = worksheet.addRow([
        record.model,
        record.condition,
        record.variant,
        formatAudCurrency(record.price),
        record.url,
      ]);

      row.getCell(5).value = {
        text: record.url,
        hyperlink: record.url,
      };

      styleDataRow(row, record);
    }

    worksheet.addRow([]);
  }

  worksheet.views = [{ state: 'frozen', ySplit: 2 }];
  await workbook.xlsx.writeFile(outputFile);
}

module.exports = {
  writeWorkbook,
};
