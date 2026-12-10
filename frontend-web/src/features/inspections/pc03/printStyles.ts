export const PC03_PRINT_STYLES = `
  @page { size: A4 portrait; margin: 20mm 20mm 20mm 25mm; }

  body { margin: 0; }
  .pc03-print {
    color: #000;
    font: 13pt/1.35 "Times New Roman", serif;
    overflow-wrap: anywhere;
  }
  .pc03-print p { margin: 0 0 2mm; orphans: 2; widows: 2; }
  .pc03-person { display: grid; grid-template-columns: 75mm minmax(0, 1fr); column-gap: 3mm; break-inside: avoid; }
  .pc03-model { text-align: right; font-weight: bold; }
  .pc03-verification code { font-size: 9pt; word-break: break-all; }
  .pc03-print h1, .pc03-print h2 {
    margin: 0;
    text-align: center;
    font-weight: bold;
    break-after: avoid;
  }
  .pc03-print h1 { font-size: 16pt; }
  .pc03-print h2 { font-size: 14pt; }
  .pc03-print h3, .pc03-print h4 {
    margin: 4mm 0 2mm;
    font-weight: bold;
    break-after: avoid;
  }
  .pc03-print hr {
    width: 32mm;
    margin: 3mm auto 6mm;
    border: 0;
    border-top: 1px solid #000;
  }
  .pc03-print ul { margin: 0 0 2mm; padding-left: 6mm; }
  .pc03-print li { margin-bottom: 2mm; break-inside: avoid; }
  .pc03-text { white-space: pre-wrap; }
  .pc03-page-count { display: inline-block; min-width: 3ch; }
  .pc03-letterhead, .pc03-signatures {
    display: grid;
    gap: 4mm;
    text-align: center;
  }
  .pc03-letterhead { grid-template-columns: 2fr 3fr; font-size: 11pt; break-inside: avoid; }
  .pc03-closing { break-inside: avoid; }
  .pc03-signatures {
    grid-template-columns: repeat(3, 1fr);
    margin-top: 6mm;
    min-height: 34mm;
    font-size: 11pt;
  }
  .pc03-verification {
    display: flex;
    align-items: center;
    gap: 3mm;
    margin: 4mm 0 0;
    font-size: 11pt;
  }
  .pc03-verification svg { width: 30mm; height: 30mm; display: block; }
`;
