import { defineHandler, defineHead, type InferProps } from "void";
import { z } from "zod";
import { getAllowedUser } from "../server/access";
import { bookmarkUrl } from "../server/bookmark-input";
import { addCollectionEntry, captureLink, listCollections, readSavedLinkPage, renameSavedLink } from "../server/collections";
import { maxBookmarkTitleLength } from "../shared/bookmarks";
import { shareLoginPath } from "../shared/share";

export const head = defineHead(() => ({ title: "フローリスト" }));

export const loader = defineHandler(async (c) => {
  const user = getAllowedUser(c.env);
  if (!user) return c.redirect(c.req.query("share") === "1" ? shareLoginPath : "/login");
  const [flow, collections] = await Promise.all([
    readSavedLinkPage(c.env.DB, user.id, c.req.query("page")),
    listCollections(c.env.DB, user.id),
  ]);
  const duplicateUrl = c.get("flowDuplicateUrl");
  return { ...flow, collections, email: user.email, duplicateUrl: typeof duplicateUrl === "string" ? duplicateUrl : null };
});

export type Props = InferProps<typeof loader>;

const linkTitle = z.string().trim().max(maxBookmarkTitleLength, "タイトルが長すぎます。");

export const actions = {
  /** Save a link with an optional title supplied by its owner. */
  capture: defineHandler.withValidator({
    body: z.object({
      url: bookmarkUrl,
      title: linkTitle.optional(),
    }),
  })(async (c, { body }) => {
    const user = getAllowedUser(c.env);
    if (!user) return c.text("ログインし直してください。", 403);
    const created = await captureLink(c.env, user.id, body.url, body.title);
    if (created) return c.redirect("/flow", 303);
    c.set("flowDuplicateUrl", body.url);
  }),
  /** Update only the title of a link belonging to the signed-in user. */
  rename: defineHandler.withValidator({
    body: z.object({ linkId: z.uuid(), title: linkTitle.min(1, "タイトルを入力してください。") }),
  })(async (c, { body }) => {
    const user = getAllowedUser(c.env);
    if (!user) return c.text("ログインし直してください。", 403);
    const updated = await renameSavedLink(c.env.DB, user.id, body.linkId, body.title);
    if (!updated) return c.text("リンクが見つかりません。", 404);
  }),
  addToCollection: defineHandler.withValidator({
    body: z.object({ collectionId: z.uuid(), linkId: z.uuid() }),
  })(async (c, { body }) => {
    const user = getAllowedUser(c.env);
    if (!user) return c.text("ログインし直してください。", 403);
    const added = await addCollectionEntry(c.env.DB, user.id, body.collectionId, body.linkId);
    if (!added) return c.text("リンクまたはコレクションが見つかりません。", 404);
  }),
};
