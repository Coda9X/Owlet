// Local downloads for the user export dialog. XLSX uses a stored ZIP archive.
window.OwletUserExport = (() => {
    const encoder = new TextEncoder();
    const xml = value => String(value ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
        .replace(/[&<>"']/g, char => ({"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&apos;"})[char]);
    function zip(files) {
        const parts = [], directory = [];
        let offset = 0, directorySize = 0;
        const crc32 = bytes => {
            let crc = 0xffffffff;
            for (const byte of bytes) {
                crc ^= byte;
                for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
            }
            return (crc ^ 0xffffffff) >>> 0;
        };
        const header = (size, fields) => {
            const bytes = new Uint8Array(size), view = new DataView(bytes.buffer);
            for (const [at, value, width] of fields) {
                if (width === 4) view.setUint32(at, value, true);
                else view.setUint16(at, value, true);
            }
            return bytes;
        };
        for (const [path, content] of Object.entries(files)) {
            const name = encoder.encode(path), data = encoder.encode(content), crc = crc32(data);
            const local = header(30, [[0,0x04034b50,4],[4,20,2],[6,0x800,2],[14,crc,4],[18,data.length,4],[22,data.length,4],[26,name.length,2]]);
            const central = header(46, [[0,0x02014b50,4],[4,20,2],[6,20,2],[8,0x800,2],[16,crc,4],[20,data.length,4],[24,data.length,4],[28,name.length,2],[42,offset,4]]);
            parts.push(local, name, data);
            directory.push(central, name);
            offset += local.length + name.length + data.length;
            directorySize += central.length + name.length;
        }
        const count = Object.keys(files).length;
        return new Blob([...parts, ...directory, header(22, [[0,0x06054b50,4],[8,count,2],[10,count,2],[12,directorySize,4],[16,offset,4]])],
            {type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
    }
    function workbook(rows) {
        const sheet = rows.map((row, i) => '<row r="' + (i + 1) + '">' + row.map(value =>
            '<c t="inlineStr"><is><t xml:space="preserve">' + xml(value) + '</t></is></c>').join("") + '</row>').join("");
        return zip({
            "[Content_Types].xml": '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
            "_rels/.rels": '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
            "xl/workbook.xml": '<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Users" sheetId="1" r:id="rId1"/></sheets></workbook>',
            "xl/_rels/workbook.xml.rels": '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
            "xl/worksheets/sheet1.xml": '<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' + sheet + '</sheetData></worksheet>'
        });
    }
    function download(format, rows, users, scope) {
        let blob;
        if (format === "xlsx") blob = workbook(rows);
        else if (format === "json") blob = new Blob([JSON.stringify({
            metadata: {exported_at: new Date().toISOString(), scope, count: users.length}, users
        }, null, 2)], {type:"application/json;charset=utf-8"});
        else {
            const csv = rows.map(row => row.map(value => {
                const cell = String(value ?? "");
                const safe = /^\s*[=+@-]/.test(cell) ? "'" + cell : cell;
                return '"' + safe.replace(/"/g, '""') + '"';
            }).join(",")).join("\r\n");
            blob = new Blob(["\ufeff", csv], {type:"text/csv;charset=utf-8"});
        }
        const url = URL.createObjectURL(blob), link = document.createElement("a");
        link.href = url;
        link.download = "users." + format;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    return {download};
})();
