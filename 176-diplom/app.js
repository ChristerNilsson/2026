function parseDiplomas(text) {
  const rows = text.split(/\r\n|\n|\r/)
    .map((line, index) => ({ line: line.trim(), number: index + 1 }))
    .filter(({ line }) => line);
  if (!rows.length) throw new Error('Textfilen är tom.');

  const [header, signature, ...entries] = rows;
  const [tournament, date] = readPair(header, 'Turnering | Datum');
  if (!signature) throw new Error('Lägg till en rad med Undertecknarens namn | Titel.');
  const [signer, signerTitle] = readPair(signature, 'Undertecknarens namn | Titel');
  if (!entries.length) throw new Error('Lägg till minst en rad med Pris | Mottagare.');

  return entries.map(entry => {
    const [award, recipient] = readPair(entry, 'Pris | Mottagare');
    return { tournament, date, award, recipient, signer, signerTitle };
  });
}

function readPair({ line, number }, format) {
  const fields = line.split('|').map(field => field.trim());
  if (fields.length !== 2 || fields.some(field => !field)) {
    throw new Error(`Rad ${number} ska ha formatet ${format}.`);
  }
  return fields;
}

const source = document.querySelector('#source');
const printButton = document.querySelector('#print');
const status = document.querySelector('#status');
const diplomas = document.querySelector('#diplomas');
const template = document.querySelector('#diploma');
let selection = 0;

source.addEventListener('change', async () => {
  const current = ++selection;
  const file = source.files[0];
  printButton.disabled = true;
  diplomas.replaceChildren();
  status.textContent = file ? 'Läser textfilen …' : 'Ingen textfil vald.';
  if (!file) return;

  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
    if (current !== selection) return;
    const entries = parseDiplomas(text);
    const pages = entries.map(entry => {
      const page = template.content.cloneNode(true);
      for (const [field, value] of Object.entries(entry)) {
        page.querySelector('.' + field).textContent = value;
      }
      return page;
    });
    diplomas.replaceChildren(...pages);
    await Promise.all([...diplomas.querySelectorAll('img')].map(img => img.decode()));
    if (current !== selection) return;
    status.textContent = `${entries.length} diplom klara för utskrift.`;
    printButton.disabled = false;
  } catch (error) {
    if (current !== selection) return;
    status.textContent = error instanceof TypeError
      ? 'Textfilen kunde inte läsas som UTF-8.'
      : error.message;
  }
});

printButton.addEventListener('click', () => window.print());
