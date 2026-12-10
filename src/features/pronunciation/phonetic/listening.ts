export type Alternative = 0 | 1;
/** A shuffled four-trial block per lesson: balanced without strict alternation.
 * Replay never draws again. Bags live only for this component's lifetime.
 */
export function createListeningDeck(random: () => number = Math.random) {
  const bags = new Map<string, Alternative[]>();
  return {
    draw(id: string): Alternative {
      let bag = bags.get(id);
      if (!bag?.length) {
        bag = [0, 0, 1, 1];
        for (let i = bag.length - 1; i > 0; i--) {
          const j = Math.floor(random() * (i + 1));
          [bag[i], bag[j]] = [bag[j], bag[i]];
        }
        bags.set(id, bag);
      }
      return bag.pop()!;
    }
  };
}
