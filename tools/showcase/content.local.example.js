/* A private layer for showing the page in person.

   Copy this file to js/content.local.js and fill it in. It is read only when the page is
   opened in showcase mode from this machine (localhost), for example with one of the
   Start showcase launchers in this folder. The published site never asks for it, and
   .gitignore keeps git from picking it up.

   Put here what you would say out loud to the person beside you but would not publish:
   the specifics of work done for an employer. Check what your employer allows first.

   Any block from js/content.js can appear. A list replaces the public list whole.
   Anything else is merged in. */

export const LOCAL = {
  proof: {
    org: "At Tesla",
    items: [
      { title: "A short name for the work", did: "What the problem was and what you did, in two sentences.", result: "What came of it, with the number." }
    ]
  }
};
