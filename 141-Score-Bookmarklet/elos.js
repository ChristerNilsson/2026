(async () => {
  'use strict';
  const players = [];
  const seen = new Set();
  const clean = cell => cell.textContent.replace(/\s+/g, ' ').trim();
  for (const table of document.querySelectorAll('table')) {
    const header = Array.from(table.rows).find(row => {
      const labels = Array.from(row.cells).map(cell => clean(cell).toUpperCase());
      return labels.includes('NAMN') && labels.some(label => /^(?:ELO|RANKING)(?:\s|$)/.test(label));
    });
    if (!header) continue;
    const labels = Array.from(header.cells).map(cell => clean(cell).toUpperCase());
    const nameIndex = labels.indexOf('NAMN');
    const eloIndex = labels.findIndex(label => /^ELO(?:\s|$)/.test(label));
    const ratingIndex = eloIndex >= 0 ? eloIndex : labels.findIndex(label => /^RANKING(?:\s|$)/.test(label));
    for (const row of table.rows) {
      if (row === header) continue;
      const nameCell = row.cells[nameIndex];
      const ratingCell = row.cells[ratingIndex];
      if (!nameCell || !ratingCell) continue;
      const name = clean(nameCell);
      if (!name || /^w\.?\s*o\.?$/i.test(name)) continue;
      const rating = clean(ratingCell);
      // RANKING can include a suffix such as S (snabb) or E.
      const elo = rating.match(/^(\d+)(?:\s*[A-Za-z])?$/)?.[1];
      if (rating && !elo && !/^[-–—]$/.test(rating)) continue;
      const action = nameCell.getAttribute('onclick') || '';
      const [, tournamentId, id] = action.match(/postshowindtournamentresultform\(['"](\d+)['"]\s*,\s*['"](\d+)['"]\)/) || [];
      const key = id || name;
      if (seen.has(key)) continue;
      seen.add(key);
      players.push({ name, elo: elo || '', tournamentId, id, fideId: '' });
    }
  }
  if (!players.length) {
    alert('Kunde inte hitta namn och Elo. Öppna turneringens deltagarlista eller ställningslista och försök igen.');
    return;
  }
  players.sort((a, b) => Number(b.elo) - Number(a.elo));
  const tab = window.open('about:blank', '_blank');
  const parser = new DOMParser();
  for (let start = 0; start < players.length; start += 6) {
    await Promise.all(players.slice(start, start + 6).map(async player => {
      if (!player.id) return;
      const profile = new URL('./ShowTournamentParticipantResultServlet', location.href);
      profile.search = new URLSearchParams({
        id: player.tournamentId, partid: player.id, sortorder: 'lastname'
      });
      try {
        const response = await fetch(profile, { signal: AbortSignal.timeout(10000) });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const page = parser.parseFromString(await response.text(), 'text/html');
        const link = page.querySelector('a[href^="https://ratings.fide.com/profile/"]');
        player.fideId = link?.getAttribute('href').match(/\/profile\/([1-9]\d*)\/?$/)?.[1] || '';
      } catch (error) {
        console.warn(`Kunde inte hämta FIDE-id för ${player.name}.`, error);
      }
    }));
  }
  const text = players.map(player => {
    const name = /[,"]/.test(player.name) ? `"${player.name.replace(/"/g, '""')}"` : player.name;
    return [player.elo, player.fideId, name].join(',');
  }).join('\r\n') + '\r\n';
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  if (tab && !tab.closed) {
    tab.location.href = url;
  } else {
    const link = document.createElement('a');
    const tournamentId = new URL(location.href).searchParams.get('id');
    link.href = url;
    link.download = tournamentId ? `elos-${tournamentId}.txt` : 'elos.txt';
    document.body.append(link);
    link.click();
    link.remove();
  }
  setTimeout(() => URL.revokeObjectURL(url), 60000);
})();
