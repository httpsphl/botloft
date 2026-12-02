// The fake daemon's links between crews and agents (spec 10.4):
// `links.list`, `links.set` and the `links.changed` that follows. The
// crew-to-crew rules (both ends there, not in the same crew) are the
// daemon's; the fake keeps the one that the page relies on.

import type { FakeBotloft, Handlers } from "./fake";
import { invalid } from "./fakeRules";
import type { CrewId, CrewLink, LinkEnd } from "./protocol.gen";

type LinkMethods = Extract<keyof Handlers, `links.${string}`>;

const same = (a: LinkEnd, b: LinkEnd) =>
  a.kind === "crew"
    ? b.kind === "crew" && a.crewId === b.crewId
    : b.kind === "bot" && a.botId === b.botId;

export class FakeLinks {
  private list: CrewLink[] = [];
  private next = 1;

  constructor(private readonly fake: FakeBotloft) {}

  /** `from` reaches `to`, made `ago` ms before now. */
  add(
    from: LinkEnd,
    to: LinkEnd,
    kinds: { talk?: boolean; read?: boolean; edit?: boolean } = { talk: true },
    ago = 0,
  ): CrewLink {
    const link: CrewLink = {
      id: `cxa_link${this.next++}`,
      from,
      to,
      talk: kinds.talk ?? false,
      read: (kinds.read ?? false) || (kinds.edit ?? false),
      edit: kinds.edit ?? false,
      createdAt: this.fake.now - ago,
    };
    this.list.push(link);
    return link;
  }

  all(): CrewLink[] {
    return [...this.list];
  }

  private crewOf(end: LinkEnd): CrewId {
    return end.kind === "crew" ? end.crewId : this.fake.bot(end.botId, false).crewId;
  }

  handlers(): Pick<Handlers, LinkMethods> {
    return {
      "links.list": () => this.all(),
      "links.set": ({ from, to, talk, read, edit }) => {
        if (this.crewOf(from) === this.crewOf(to)) {
          throw invalid("both ends are in the same crew, whose agents already talk");
        }
        const had = this.list.find((link) => same(link.from, from) && same(link.to, to));
        const kinds = { talk, read: read || edit, edit };
        if (!talk && !read && !edit) {
          this.list = this.list.filter((link) => link !== had);
        } else if (had) {
          Object.assign(had, kinds);
        } else {
          this.add(from, to, kinds);
        }
        const links = this.all();
        this.fake.emit({ name: "links.changed", params: links });
        return links;
      },
    };
  }
}
