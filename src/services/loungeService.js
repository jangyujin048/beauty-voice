import supabase from "../api/supabase";
export const LOUNGE_BUCKET = "bc-lounge-photos";
export async function loungeRpc(name, args) {
  const { data, error } = await supabase.rpc(`bv_lounge_${name}`, args);
  if (error) {
    if (["PGRST202", "42P01"].includes(error.code))
      throw new Error("BC 라운지 적용 SQL을 먼저 실행해주세요.");
    const failure = new Error(
      error.message || "처리하지 못했어요. 다시 시도해주세요.",
    );
    failure.code = error.code;
    throw failure;
  }
  return data;
}
export async function saveProfile(profile, file) {
  let path = profile.avatar_path;
  let uploaded = null;
  if (file) {
    const ext = {
      "image/jpeg": "jpg",
      "image/png": "png",
      "image/webp": "webp",
    }[file.type];
    if (!ext || file.size > 5 * 1024 * 1024)
      throw new Error("JPG·PNG·WebP 사진을 5MB 이하로 선택해주세요.");
    path = `${profile.id}/${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage
      .from(LOUNGE_BUCKET)
      .upload(path, file, { upsert: false, contentType: file.type });
    if (error) throw new Error("사진을 올리지 못했어요. 다시 시도해주세요.");
    uploaded = path;
  }
  try {
    return await loungeRpc("save", {
      p_intro: profile.intro,
      p_interests: profile.interests,
      p_message: profile.message,
      p_avatar: path,
      p_published: profile.published,
      p_version: profile.updated_at,
    });
  } catch (error) {
    // A lost response may follow a committed save: only clean up definite DB rejections.
    if (uploaded && ["23514", "42501", "40001", "22001"].includes(error.code))
      await supabase.storage
        .from(LOUNGE_BUCKET)
        .remove([uploaded])
        .catch(() => {});
    throw error;
  }
}
export async function removeLoungePhoto(path) {
  if (path)
    await supabase.storage
      .from(LOUNGE_BUCKET)
      .remove([path])
      .catch(() => {});
}
