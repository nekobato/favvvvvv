<script setup lang="ts">
import { Link, useForm } from "@void/vue";
import { computed, nextTick, onMounted, ref, useTemplateRef } from "vue";
import ActionIcon from "../components/ActionIcon.vue";
import DashboardToast from "../components/DashboardToast.vue";
import LinkPagination from "../components/LinkPagination.vue";
import SavedLinkItems from "../components/SavedLinkItems.vue";
import WorkspaceHeader from "../components/WorkspaceHeader.vue";
import { maxBookmarkTitleLength, maxBookmarkUrlLength } from "../shared/bookmarks";
import type { SavedLink } from "../shared/collections";
import { readShareFragment } from "../shared/share";
import type { Props } from "./flow.server";

type Feedback =
  | { kind: "info"; message: string }
  | { kind: "saved" }
  | { kind: "duplicate"; url: string }
  | { kind: "error"; detail?: string };

const props = defineProps<Props>();
const capture = useForm("/flow?capture", { url: "", title: "" }, { throwOnError: false });
const rename = useForm("/flow?rename", { linkId: "", title: "" }, { throwOnError: false });
const editor = useTemplateRef<HTMLDialogElement>("editor");
const toast = useTemplateRef<InstanceType<typeof DashboardToast>>("toast");
const editTitleInput = useTemplateRef<HTMLInputElement>("editTitleInput");
const renameError = ref("");
const add = useForm("/flow?addToCollection", { linkId: "", collectionId: "" }, { throwOnError: false });
const picker = useTemplateRef<HTMLDialogElement>("picker");
const captureInput = useTemplateRef<HTMLInputElement>("captureInput");
const titleInput = useTemplateRef<HTMLInputElement>("titleInput");
const ready = ref(false);
const selected = ref<SavedLink>();
const feedback = ref<Feedback>();
const collectionNames = computed(() => new Map(props.collections.map(({ id, name }) => [id, name])));
const available = computed(() => props.collections.filter(({ id }) => !selected.value?.collectionIds.includes(id)));

onMounted(() => {
  const url = readShareFragment(window.location.hash);
  const input = captureInput.value;
  if (url && input && !input.value) {
    input.value = url;
    feedback.value = { kind: "info", message: "共有された URL を確認して追加できます。" };
  } else if (url === "") {
    feedback.value = { kind: "info", message: "共有内容に HTTP または HTTPS の URL が見つかりませんでした。" };
  }
  ready.value = true;
});

/** Clear the previous result when editing the draft. */
function clearCaptureFeedback() {
  feedback.value = undefined;
  capture.clearErrors();
}

/** Keep both fields available for retry until the server confirms the submission. */
async function captureUrl() {
  const input = captureInput.value;
  const title = titleInput.value;
  if (!input || !title || capture.pending) return;
  feedback.value = undefined;
  capture.data.url = input.value;
  capture.data.title = title.value;
  try {
    await capture.post();
    if (capture.wasSuccessful) {
      feedback.value = props.duplicateUrl ? { kind: "duplicate", url: props.duplicateUrl } : { kind: "saved" };
      input.value = "";
      title.value = "";
    } else {
      const detail = capture.errors.url || capture.errors.title || (capture.error?.status === 403 ? capture.error.message : undefined);
      feedback.value = { kind: "error", detail };
    }
  } catch {
    feedback.value = { kind: "error" };
  }
  await nextTick();
  if (capture.errors.title) title.focus();
  else input.focus();
}

/** Start a separate edit draft without disturbing the new-link form. */
async function editTitle(item: SavedLink) {
  selected.value = item;
  rename.data.linkId = item.id;
  rename.data.title = item.title;
  rename.clearErrors();
  rename.clearError();
  renameError.value = "";
  await nextTick();
  editor.value?.showModal();
  editTitleInput.value?.select();
}

/** Keep the dialog open for corrections or a retry if saving fails. */
async function saveTitle() {
  if (rename.pending || !rename.data.title.trim()) return;
  renameError.value = "";
  try {
    await rename.post({ preserveScroll: true });
    if (rename.wasSuccessful) {
      editor.value?.close();
      toast.value?.show("タイトルを更新しました。");
      return;
    }
    renameError.value = rename.errors.title || rename.error?.message || "タイトルを保存できませんでした。";
  } catch {
    renameError.value = "タイトルを保存できませんでした。もう一度お試しください。";
  }
}

async function chooseCollection(item: SavedLink) {
  selected.value = item;
  add.data.linkId = item.id;
  add.data.collectionId = available.value[0]?.id ?? "";
  add.clearErrors();
  add.clearError();
  await nextTick();
  picker.value?.showModal();
}

async function addLink() {
  feedback.value = undefined;
  await add.post();
  if (add.wasSuccessful) {
    feedback.value = { kind: "info", message: "コレクションに追加しました。" };
    picker.value?.close();
  }
}
</script>

<template>
  <WorkspaceHeader :email="props.email" section="flow" />
  <main class="workspace">
    <h1 class="sr-only">フローリスト</h1>
    <form class="capture-form" aria-label="リンクを追加" @submit.prevent="captureUrl">
      <label for="capture-url" class="sr-only">リンクの URL</label>
      <input
        id="capture-url" ref="captureInput" class="input" type="url" name="url"
        :maxlength="maxBookmarkUrlLength" placeholder="https://…" required :disabled="capture.pending"
        :aria-invalid="!!capture.errors.url"
        :aria-describedby="feedback?.kind === 'error' ? 'flow-feedback' : undefined"
        @input="clearCaptureFeedback"
      />
      <label for="capture-title" class="sr-only">タイトル（任意、空欄なら自動取得）</label>
      <input
        id="capture-title" ref="titleInput" class="input" type="text" name="title"
        :maxlength="maxBookmarkTitleLength" placeholder="タイトル（省略時は自動取得）" :disabled="capture.pending"
        :aria-invalid="!!capture.errors.title"
        :aria-describedby="capture.errors.title ? 'flow-feedback' : undefined"
        @input="clearCaptureFeedback"
      />
      <button
        class="button size-icon type-primary" type="submit" aria-label="リンクを追加" title="リンクを追加"
        :disabled="!ready || capture.pending"
      >
        <ActionIcon name="add" />
      </button>
    </form>
    <p
      id="flow-feedback" class="workspace-message feedback" role="status" aria-atomic="true"
      :class="{ 'is-saved': feedback?.kind === 'saved', 'is-error': feedback?.kind === 'error' }"
    >
      <template v-if="capture.pending">リンクを追加しています…</template>
      <template v-else-if="feedback?.kind === 'saved'"><ActionIcon name="check" /> 保存しました</template>
      <template v-else-if="feedback?.kind === 'duplicate'">
        登録済み ·
        <a :href="feedback.url" target="_blank" rel="noopener noreferrer" aria-label="開く（新しいタブ）">
          開く <ActionIcon name="external" />
        </a>
      </template>
      <template v-else-if="feedback?.kind === 'error'">
        保存できませんでした<span v-if="feedback.detail">。{{ feedback.detail }}</span>
      </template>
      <template v-else>{{ feedback?.message }}</template>
    </p>
    <SavedLinkItems v-if="props.links.length" :items="props.links">
      <template #default="{ item }">
        <button
          class="button size-icon" type="button" :aria-label="`タイトルを編集 ${item.title}`"
          title="タイトルを編集" @click="editTitle(item)"
        >
          <ActionIcon name="edit" />
        </button>
        <button
          class="button size-icon" type="button" :aria-label="`コレクションに追加 ${item.title}`"
          title="コレクションに追加" @click="chooseCollection(item)"
        >
          <ActionIcon name="folderAdd" />
        </button>
      </template>
    </SavedLinkItems>
    <p v-else class="workspace-message">リンクはまだありません。</p>
    <LinkPagination path="/flow" :page="props.page" :page-count="props.pageCount" />
  </main>

  <DashboardToast ref="toast" />
  <dialog ref="editor" class="dialog" aria-labelledby="edit-heading" @cancel="rename.pending && $event.preventDefault()">
    <h2 id="edit-heading">タイトルを編集</h2>
    <p class="edit-url">{{ selected?.url }}</p>
    <form class="picker-form" @submit.prevent="saveTitle">
      <label for="edit-title">タイトル</label>
      <input
        id="edit-title" ref="editTitleInput" v-model="rename.data.title" class="input" type="text"
        :maxlength="maxBookmarkTitleLength" required autofocus :disabled="rename.pending"
        :aria-invalid="!!rename.errors.title" :aria-describedby="renameError ? 'rename-error' : undefined"
        @input="renameError = ''"
      />
      <p v-if="renameError" id="rename-error" class="error" role="alert">{{ renameError }}</p>
      <div class="dialog-actions">
        <button class="button" type="button" :disabled="rename.pending" @click="editor?.close()">キャンセル</button>
        <button
          class="button type-primary" type="submit"
          :disabled="rename.pending || !rename.data.title.trim() || rename.data.title.trim() === selected?.title"
        >
          {{ rename.pending ? "保存中…" : "保存" }}
        </button>
      </div>
    </form>
  </dialog>

  <dialog ref="picker" class="dialog" aria-labelledby="picker-title" @cancel="add.pending && $event.preventDefault()">
    <div class="picker-heading">
      <h2 id="picker-title">コレクションに追加</h2>
      <button
        class="button size-icon" type="button" aria-label="閉じる" title="閉じる"
        :disabled="add.pending" @click="picker?.close()"
      >
        <ActionIcon name="close" />
      </button>
    </div>
    <p v-if="selected" class="selected">{{ selected.title }}</p>
    <form v-if="available.length" class="picker-form" @submit.prevent="addLink">
      <label for="target-collection">追加先</label>
      <select id="target-collection" v-model="add.data.collectionId" class="input" required autofocus>
        <option v-for="collection in available" :key="collection.id" :value="collection.id">
          {{ collection.name }}
        </option>
      </select>
      <p v-if="add.error" class="error" role="alert">{{ add.error.message }}</p>
      <div class="dialog-actions">
        <button class="button type-primary" type="submit" :disabled="add.pending">追加</button>
      </div>
    </form>
    <p v-else-if="props.collections.length" class="workspace-message">すべてのコレクションに追加済みです。</p>
    <p v-else class="workspace-message"><Link href="/collections">コレクションを作成</Link></p>
    <ul v-if="selected?.collectionIds.length" class="memberships" aria-label="追加済みのコレクション">
      <li v-for="id in selected.collectionIds" :key="id">
        <Link :href="`/collections/${id}`">{{ collectionNames.get(id) }}</Link>
      </li>
    </ul>
  </dialog>
</template>

<style scoped>
.capture-form {
  display: grid;
  grid-template-columns: minmax(0, 3fr) minmax(260px, 2fr) auto;
  max-inline-size: none;
}

@media (max-width: 640px) {
  .capture-form {
    grid-template-columns: minmax(0, 1fr) auto;
  }

  #capture-url {
    grid-column: 1 / -1;
  }
}

.feedback {
  margin-block-start: 8px;
}

.feedback.is-saved {
  color: var(--accent);
}

.feedback.is-error {
  color: var(--danger);
  overflow-wrap: anywhere;
}

.feedback svg {
  inline-size: 16px;
  block-size: 16px;
  vertical-align: -3px;
}

.picker-heading {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}

.edit-url {
  max-block-size: 6em;
  overflow: auto;
  color: var(--muted);
  font-size: 13px;
}

.edit-url,
.selected {
  margin-block-start: 8px;
  overflow-wrap: anywhere;
}

.picker-form {
  display: grid;
  gap: 8px;
  margin-block-start: 16px;
}

.picker-form label {
  font-size: 14px;
  font-weight: 650;
}

.picker-form select {
  font: inherit;
}

.memberships {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 16px;
  margin: 16px 0 0;
  padding: 0;
  list-style: none;
  font-size: 14px;
}
</style>
