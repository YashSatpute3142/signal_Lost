// Short messages for what the Explorer just did, from the server's interaction:result.
// Things the player already sees happen (doors, the card, batteries) say nothing here.
export function noticeFor({ result }) {
  switch (result) {
    case 'COLLECTED': return 'Collected.';
    case 'REQUESTED': return 'Access requested. Waiting for the Operator.';
    case 'APPROVED': return 'Approved. Hold E to download the logs.';
    case 'RESTORED': return 'Power restored. Extraction is open.';
    case 'CANCELLED': return 'Restart interrupted. Hold E to try again.';
    case 'LOCKED': return 'That is not available yet.';
    default: return '';
  }
}
