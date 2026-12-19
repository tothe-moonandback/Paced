// Things app.js owns that the feature modules need. app.js fills these in at start.
export const ctx = {
  config: { publicKey: null, mail: false, chat: false },
  allDeadlines: () => [],
  plan: () => ({ blocks: [], warnings: [] }),
};
