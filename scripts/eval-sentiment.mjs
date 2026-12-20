import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const labels = ['positive', 'neutral', 'negative'];
const columns = [...labels, 'unavailable'];
export function evaluate(rows) {
    if (!Array.isArray(rows) || !rows.length) throw new Error('Expected a nonempty JSON array');
    const seen = new Set();
    const matrix = labels.map(() => columns.map(() => 0));
    for (const [index, row] of rows.entries()) {
        const { id, symbol, actual, predicted } = row ?? {};
        const key = JSON.stringify([id, symbol]);
        if (typeof id !== 'string' || !id.trim() || typeof symbol !== 'string' ||
            !/^[A-Z0-9][A-Z0-9.-]{0,23}$/.test(symbol) || seen.has(key) ||
            !labels.includes(actual) || !columns.includes(predicted)) throw new Error('Invalid or duplicate row ' + (index + 1));
        seen.add(key);
        matrix[labels.indexOf(actual)][columns.indexOf(predicted)]++;
    }
    const classes = labels.map((label, i) => {
        const support = matrix[i].reduce((sum, n) => sum + n, 0);
        const predictions = matrix.reduce((sum, row) => sum + row[i], 0);
        const hits = matrix[i][i];
        return { label, support, precision: hits / (predictions || 1), recall: hits / (support || 1),
            f1: 2 * hits / ((support + predictions) || 1) };
    });
    const correct = matrix.reduce((sum, row, i) => sum + row[i], 0);
    const covered = rows.length - matrix.reduce((sum, row) => sum + row[3], 0);
    return { count: rows.length, classes, macroF1: classes.reduce((sum, c) => sum + c.f1, 0) / labels.length,
        accuracy: correct / rows.length, coverage: covered / rows.length,
        confusionMatrix: { actual: labels, predicted: columns, counts: matrix } };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
    const path = process.argv[2];
    const file = path || new URL('./sentiment-fixture.json', import.meta.url);
    console.log(path ? 'Offline supplied predictions' : 'Synthetic plumbing fixture with hand-written predictions');
    console.log(JSON.stringify(evaluate(JSON.parse(readFileSync(file, 'utf8'))), null, 2));
}
