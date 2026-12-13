// Scharnagl numbering, with 518 as the orthodox starting position.
export function startFen960(number) {
  if (!Number.isInteger(number) || number < 0 || number >= 960) throw new RangeError('Chess960');
  const rank = Array(8).fill('');
  const free = () => rank.flatMap((piece, i) => piece ? [] : [i]);
  rank[2 * (number % 4) + 1] = 'B';
  rank[2 * (Math.floor(number / 4) % 4)] = 'B';
  rank[free()[Math.floor(number / 16) % 6]] = 'Q';
  const slots = free();
  let pair = Math.floor(number / 96);
  for (let i = 0; i < 4; i++) {
    if (pair < 4 - i) {
      rank[slots[i]] = rank[slots[i + 1 + pair]] = 'N';
      break;
    }
    pair -= 4 - i;
  }
  free().forEach((square, i) => { rank[square] = 'RKR'[i]; });
  const white = rank.join('');
  return white.toLowerCase() + '/pppppppp/8/8/8/8/PPPPPPPP/' + white + ' w KQkq - 0 1';
}
