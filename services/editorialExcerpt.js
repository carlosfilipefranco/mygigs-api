// A short, verbatim introduction for cards. The article itself is never changed.
const sql = "LEFT(COALESCE(NULLIF(TRIM(r.summary), ''), r.body), 500)";
function excerpt(value) {
    const text = String(value || '').trim().split(/\r?\n\s*\r?\n/)[0].replace(/\s+/g, ' ');
    if (text.length <= 320) return text;
    return text.slice(0, 317).replace(/\s+\S*$/, '') + '…';
}
module.exports = {sql, excerpt};
