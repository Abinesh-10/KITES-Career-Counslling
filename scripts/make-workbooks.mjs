/**
 * Builds the downloadable student workbooks into public/resources.
 * Run `node scripts/make-workbooks.mjs` after editing the text below.
 * Uses only the PDF format's built-in Helvetica fonts, so it needs no library.
 */
import { mkdirSync, writeFileSync } from "node:fs";

const W = 595;
const H = 842;
const M = 48;
const TEAL = "0.055 0.290 0.302";
const CORAL = "0.949 0.420 0.357";
const GOLD = "0.957 0.718 0.192";
const GREY = "0.62 0.64 0.64";
const INK = "0.125 0.145 0.169";

const esc = (s) => s.replace(/[\\()]/g, "\\$&");

/** Approximate wrapping: Helvetica averages about half the point size per character. */
function wrap(text, size, width) {
  const limit = Math.floor(width / (size * 0.52));
  const lines = [""];
  for (const word of text.split(" ")) {
    const last = lines[lines.length - 1];
    if (last && `${last} ${word}`.length > limit) lines.push(word);
    else lines[lines.length - 1] = last ? `${last} ${word}` : word;
  }
  return lines;
}

function document(title, blocks) {
  const pages = [];
  let ops;
  let y;

  const text = (value, x, at, size, bold = false, colour = INK) =>
    ops.push(`BT /${bold ? "F2" : "F1"} ${size} Tf ${colour} rg ${x} ${at} Td (${esc(value)}) Tj ET`);
  const rule = (x1, at, x2, colour = GREY, weight = 0.6) =>
    ops.push(`${colour} RG ${weight} w ${x1} ${at} m ${x2} ${at} l S`);
  const box = (x, at, w, h) => ops.push(`${GREY} RG 0.6 w ${x} ${at} ${w} ${h} re S`);

  const patang = (cx, top, s) => {
    const p = (x, py) => `${cx + x * s} ${top - py * s}`;
    ops.push(`${TEAL} rg ${p(0, 0)} m ${p(-18, 19)} l ${p(0, 37)} l f`);
    ops.push(`${CORAL} rg ${p(0, 0)} m ${p(18, 19)} l ${p(0, 37)} l f`);
    ops.push(`${GOLD} rg ${p(0, 35)} m ${p(-7, 46)} l ${p(7, 46)} l f`);
    ops.push(`1 1 1 RG 1.1 w ${p(0, 1)} m ${p(0, 36)} l S ${p(-15, 19)} m ${p(-9, 9)} ${p(9, 9)} ${p(15, 19)} c S`);
  };

  const newPage = () => {
    ops = [];
    pages.push(ops);
    patang(M + 14, H - 30, 0.75);
    text("KITES Career Counselling", M + 36, H - 48, 11, true, TEAL);
    text("Discover. Explore. Choose.", M + 36, H - 62, 9, false, TEAL);
    rule(M, H - 78, W - M, TEAL, 1.5);
    text(title, M, 28, 8, false, GREY);
    text(`Page ${pages.length}`, W - M - 34, 28, 8, false, GREY);
    y = H - 110;
  };
  const need = (height) => {
    if (y - height < 60) newPage();
  };
  const paragraph = (value, size = 10.5, bold = false, colour = INK) => {
    for (const line of wrap(value, size, W - M * 2)) {
      need(size + 6);
      text(line, M, y, size, bold, colour);
      y -= size + 5;
    }
  };

  newPage();
  paragraph(title, 20, true, TEAL);
  y -= 4;
  text("Name: ______________________      Class: ________      Date: ____________", M, y, 10);
  y -= 24;

  for (const block of blocks) {
    if (block.h) {
      need(70);
      y -= 8;
      paragraph(block.h, 13, true, TEAL);
      y -= 3;
    } else if (block.p) {
      paragraph(block.p);
      y -= 5;
    } else if (block.q) {
      need(24 + (block.lines ?? 2) * 24);
      paragraph(block.q, 10.5, true);
      for (let i = 0; i < (block.lines ?? 2); i++) {
        y -= 16;
        rule(M, y, W - M);
        y -= 6;
      }
      y -= 8;
    } else if (block.check) {
      for (const item of block.check) {
        const lines = wrap(item, 10.5, W - M * 2 - 24);
        need(lines.length * 16 + 6);
        box(M, y - 2, 11, 11);
        for (const line of lines) {
          text(line, M + 22, y, 10.5);
          y -= 15.5;
        }
        y -= 5;
      }
    } else if (block.table) {
      const { columns, rows } = block.table;
      const first = 150;
      const cell = (W - M * 2 - first) / columns.length;
      const rowHeight = 34;
      need(rowHeight * 3);
      const head = () => {
        box(M, y - 14, first, 24);
        columns.forEach((c, i) => {
          box(M + first + i * cell, y - 14, cell, 24);
          text(c, M + first + i * cell + 6, y - 6, 9.5, true, TEAL);
        });
        y -= 14;
      };
      head();
      for (const row of rows) {
        if (y - rowHeight < 60) {
          newPage();
          head();
        }
        box(M, y - rowHeight, first, rowHeight);
        wrap(row, 9.5, first - 12).forEach((line, i) => text(line, M + 6, y - 14 - i * 12, 9.5));
        columns.forEach((_, i) => box(M + first + i * cell, y - rowHeight, cell, rowHeight));
        y -= rowHeight;
      }
      y -= 22;
    }
  }

  // assemble the PDF file
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", ""];
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  const kids = [];
  for (const page of pages) {
    const stream = page.join("\n");
    objects.push(`<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`);
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${objects.length} 0 R >>`);
    kids.push(`${objects.length} 0 R`);
  }
  objects[1] = `<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${kids.length} >>`;

  let out = "%PDF-1.4\n";
  const offsets = objects.map((body, i) => {
    const offset = Buffer.byteLength(out, "latin1");
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return offset;
  });
  const xref = Buffer.byteLength(out, "latin1");
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  out += offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info << /Title (${esc(title)}) /Author (KITES Career Counselling) >> >>\nstartxref\n${xref}\n%%EOF\n`;
  return { bytes: Buffer.from(out, "latin1"), pages: pages.length };
}

const FILES = {
  "know-yourself-workbook": ["Know Yourself Workbook", [
    { p: "There are no right or wrong answers. Write what is true for you today. Your answers can change." },
    { h: "What you enjoy" },
    { q: "Which school subjects or topics do you look forward to? What do you like about them?", lines: 3 },
    { q: "What do you do in your free time that makes you lose track of the hours?", lines: 3 },
    { q: "Which tasks do you usually put off? Why?", lines: 3 },
    { h: "What you do well" },
    { q: "What do friends, family or teachers ask for your help with?", lines: 3 },
    { q: "Describe something difficult that you worked through. What helped you?", lines: 4 },
    { h: "How you like to work" },
    { p: "Tick the statements that sound like you." },
    { check: ["I like working out how things work.", "I like looking after people or living things.", "I like making or designing things.", "I like working with numbers and patterns.", "I like explaining ideas to others.", "I like organising people, plans or events.", "I like finding answers to questions nobody has asked me to."] },
    { h: "Looking ahead" },
    { q: "What matters to you in future work? (For example: learning, income, stability, helping others, freedom.)", lines: 4 },
    { q: "Three things you want to find out more about:", lines: 4 },
  ]],
  "stream-comparison-worksheet": ["Stream Comparison Worksheet", [
    { p: "Use this to compare the subject combinations you are considering. PCM means Physics, Chemistry and Mathematics. PCB means Physics, Chemistry and Biology. Use the last column for design or any other option." },
    { h: "Compare side by side" },
    { table: { columns: ["PCM", "PCB", "Design / other"], rows: ["Subjects I would enjoy", "Subjects I would find hard", "My recent marks in related subjects", "Courses this could lead to", "Careers I want to read about", "Entrance examinations to look up", "What my family thinks", "Questions I still have"] } },
    { h: "Reflect" },
    { q: "Which option are you leaning towards today, and why?", lines: 4 },
    { q: "What would you need to learn before you could be more confident?", lines: 4 },
  ]],
  "course-college-comparison": ["Course and College Comparison Sheet", [
    { p: "Fill this in from official websites and prospectuses. Rules, fees and dates change every year, so note where and when you checked." },
    { h: "Your shortlist" },
    { table: { columns: ["Option 1", "Option 2", "Option 3"], rows: ["Course name", "College or university", "Eligibility conditions", "How admission works", "Course length", "Total estimated cost", "Location and living arrangements", "Approval or accreditation status", "Last date to apply", "Official website", "Date I checked this"] } },
    { q: "What stands out about each option?", lines: 5 },
  ]],
};

mkdirSync("public/resources", { recursive: true });
for (const [name, [title, blocks]] of Object.entries(FILES)) {
  const { bytes, pages } = document(title, blocks);
  writeFileSync(`public/resources/${name}.pdf`, bytes);
  console.log(`${name}.pdf  ${pages} page(s)  ${bytes.length} bytes`);
}
