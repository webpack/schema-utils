import { getCommitInfo, getPullRequestInfo } from "@changesets/get-github-info";

/** @import { ChangelogFunctions } from "@changesets/types" */

/**
 * @returns {{ GITHUB_SERVER_URL: string }} value
 */
function readEnv() {
  const GITHUB_SERVER_URL =
    process.env.GITHUB_SERVER_URL || "https://github.com";
  return { GITHUB_SERVER_URL };
}

/** @type {ChangelogFunctions} */
const changelogFunctions = {
  getDependencyReleaseLine: async (
    changesets,
    dependenciesUpdated,
    options,
  ) => {
    if (!options.repo) {
      throw new Error(
        'Please provide a repo to this changelog generator like this:\n"changelog": ["@changesets/changelog-github", { "repo": "org/repo" }]',
      );
    }
    if (dependenciesUpdated.length === 0) return "";

    const changesetLink = `- Updated dependencies [${(
      await Promise.all(
        changesets.map(async (cs) => {
          if (cs.commit) {
            const info = await getCommitInfo({
              repo: options.repo,
              commit: cs.commit,
            });
            return info && info.commit.markdownLink;
          }
        }),
      )
    )
      .filter(Boolean)
      .join(", ")}]:`;

    const updatedDependenciesList = dependenciesUpdated.map(
      (dependency) => `  - ${dependency.name}@${dependency.newVersion}`,
    );

    return [changesetLink, ...updatedDependenciesList].join("\n");
  },
  getReleaseLine: async (changeset, type, options) => {
    const { GITHUB_SERVER_URL } = readEnv();
    if (!options || !options.repo) {
      throw new Error(
        'Please provide a repo to this changelog generator like this:\n"changelog": ["@changesets/changelog-github", { "repo": "org/repo" }]',
      );
    }

    /** @type {number | undefined} */
    let prFromSummary;
    /** @type {string | undefined} */
    let commitFromSummary;
    /** @type {string[]} */
    const usersFromSummary = [];

    const replacedChangelog = changeset.summary
      .replace(/^\s*(?:pr|pull|pull\s+request):\s*#?(\d+)/im, (_, pr) => {
        const num = Number(pr);
        if (!Number.isNaN(num)) prFromSummary = num;
        return "";
      })
      .replace(/^\s*commit:\s*([^\s]+)/im, (_, commit) => {
        commitFromSummary = commit;
        return "";
      })
      .replaceAll(/^\s*(?:author|user):\s*@?([^\s]+)/gim, (_, user) => {
        usersFromSummary.push(user);
        return "";
      })
      .trim();

    const [firstLine, ...futureLines] = replacedChangelog
      .split("\n")
      .map((l) => l.trimEnd());

    const links = await (async () => {
      if (prFromSummary !== undefined) {
        const info = await getPullRequestInfo({
          repo: options.repo,
          pull: prFromSummary,
        });
        // A pull request that is not found falls back to the commit below
        if (info) {
          let links = {
            commit: (info.commit && info.commit.markdownLink) || null,
            pull: info.pull.markdownLink,
            user: (info.author && info.author.markdownLink) || null,
          };
          if (commitFromSummary) {
            const shortCommitId = commitFromSummary.slice(0, 7);
            links = {
              ...links,
              commit: `[\`${shortCommitId}\`](${GITHUB_SERVER_URL}/${options.repo}/commit/${commitFromSummary})`,
            };
          }
          return links;
        }
      }
      const commitToFetchFrom = commitFromSummary || changeset.commit;
      if (commitToFetchFrom) {
        const info = await getCommitInfo({
          repo: options.repo,
          commit: commitToFetchFrom,
        });
        return {
          commit: (info && info.commit.markdownLink) || null,
          pull: (info && info.pull && info.pull.markdownLink) || null,
          user: (info && info.author && info.author.markdownLink) || null,
        };
      }
      return {
        commit: null,
        pull: null,
        user: null,
      };
    })();

    const users = usersFromSummary.length
      ? usersFromSummary
          .map(
            (userFromSummary) =>
              `[@${userFromSummary}](${GITHUB_SERVER_URL}/${userFromSummary})`,
          )
          .join(", ")
      : links.user;

    let suffix = "";
    const reference = links.pull || links.commit;
    if (reference || users) {
      suffix = `(${[users && `by ${users}`, reference && `in ${reference}`].filter(Boolean).join(" ")})`;
    }

    // Changesets 3 does not run Prettier on the changelog, so keep empty lines free of spaces
    return `\n\n- ${firstLine} ${suffix}\n${futureLines.map((l) => (l ? `  ${l}` : l)).join("\n")}`;
  },
};

export default changelogFunctions;
