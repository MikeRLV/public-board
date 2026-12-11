// Browser helper: send a tag vote through the server route (/api/vote).
// `siblings` applies the vote to every listing of the same show (used by "add tag").
// Returns true when the vote was recorded.
export async function castVote(flyerId: string, tag: string, vote: 1 | -1, siblings = false): Promise<boolean> {
  try {
    const res = await fetch('/api/vote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ flyerId, tag, vote, siblings }),
    });
    if (res.status === 429) {
      alert('Too many votes from your network. Try again in a few minutes.');
      return false;
    }
    return res.ok;
  } catch {
    return false;
  }
}
