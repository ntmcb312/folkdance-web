// Tin tức & hoạt động của nhà trường — giao diện trình duyệt.
// Mọi nội dung hiển thị bằng textContent / thuộc tính DOM, KHÔNG dùng innerHTML, nên bài viết không thể chèn mã.
// Chỉ giáo viên (đã xác minh mật khẩu ở góc trên) thấy khung đăng bài; máy chủ vẫn kiểm tra quyền ở mọi thao tác ghi.

const IMAGE_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(?:jpg|png|webp)$/i;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const VIDEO_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(?:mp4|webm)$/i;
const EMBED_RE = /^https:\/\/(?:www\.youtube-nocookie\.com\/embed\/[\w-]{11}|player\.vimeo\.com\/video\/\d+)$/;
const VIDEO_HOSTS = ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be', 'www.youtu.be', 'vimeo.com', 'www.vimeo.com', 'player.vimeo.com'];
const VIDEO_TYPES = ['video/mp4', 'video/webm'];
const VIDEO_LIMIT = 300 * 1024 * 1024;        // trùng giới hạn video đính kèm của máy chủ
const MAX_VIDEOS = 4;
const IMAGE_UPLOAD_LIMIT = 5 * 1024 * 1024;   // trùng giới hạn của máy chủ
const IMAGE_INPUT_LIMIT = 30 * 1024 * 1024;   // ảnh gốc từ điện thoại có thể lớn; sẽ được nén lại
const IMAGE_MAX_SIDE = 1600;
const PAGE_SIZE = 6;
const HIGHLIGHT_COUNT = 4;

/** 2026-11-13 → 13.11.2026 */
export function formatNewsDate(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || ''));
  return m ? `${m[3]}.${m[2]}.${m[1]}` : '';
}
/** Tách nội dung thành các đoạn văn (mỗi dòng/đoạn một <p>). */
export function splitParagraphs(text) {
  return String(text || '').split(/\n+/).map(line => line.trim()).filter(Boolean);
}
/** Chỉ tạo đường dẫn ảnh từ mã ảnh hợp lệ; ngược lại trả null. */
export function imageUrl(imageId) {
  return typeof imageId === 'string' && IMAGE_ID_RE.test(imageId) ? '/api/news/image/' + encodeURIComponent(imageId) : null;
}
/** Bài mới nhất làm nổi bật, các bài kế tiếp ở cột "Tin nổi bật", còn lại ở danh sách bên dưới. */
export function layoutNews(posts, {highlights = HIGHLIGHT_COUNT} = {}) {
  const list = Array.isArray(posts) ? posts : [];
  return {featured: list[0] || null, highlights: list.slice(1, 1 + highlights), rest: list.slice(1 + highlights)};
}
export function metaText(post) {
  return [formatNewsDate(post?.date), post?.category, post?.videoCount > 0 ? '▶ Video' : ''].filter(Boolean).join(' · ');
}
/** Đường dẫn phát tệp video đã tải lên; mã không hợp lệ trả null. */
export function videoUrl(id) {
  return typeof id === 'string' && VIDEO_ID_RE.test(id) ? '/api/news/video/' + encodeURIComponent(id) : null;
}
/** Chỉ cho nhúng YouTube (nocookie) hoặc Vimeo, đúng khuôn địa chỉ; mọi địa chỉ khác bị bỏ. */
export function embedUrl(value) {
  return typeof value === 'string' && EMBED_RE.test(value) ? value : null;
}
/** Danh sách video hợp lệ của bài để hiển thị: {kind:'file', src} hoặc {kind:'link', src, href}. */
export function videoItems(post) {
  const out = [];
  for (const item of Array.isArray(post?.videos) ? post.videos : []) {
    if (item?.kind === 'file' && videoUrl(item.id)) out.push({kind: 'file', src: videoUrl(item.id), poster: imageUrl(item.posterId)});
    else if (item?.kind === 'link' && embedUrl(item.embed)) out.push({kind: 'link', src: item.embed, href: typeof item.url === 'string' ? item.url : ''});
  }
  return out;
}
/**
 * Ảnh nền của bài trong danh sách: ảnh minh họa; nếu không có thì lấy từ video đầu tiên
 * (ảnh bìa đã chụp, ảnh thu nhỏ YouTube, hoặc khung hình đầu của video tải lên).
 */
export function thumbSource(post) {
  const img = imageUrl(post?.imageId);
  if (img) return {type: 'img', src: img, fromVideo: false};
  const m = /^(poster|file|yt):(.+)$/.exec(String(post?.videoThumb || ''));
  if (!m) return null;
  if (m[1] === 'poster' && imageUrl(m[2])) return {type: 'img', src: imageUrl(m[2]), fromVideo: true};
  if (m[1] === 'yt' && /^[\w-]{11}$/.test(m[2])) return {type: 'img', src: `https://i.ytimg.com/vi/${m[2]}/hqdefault.jpg`, fromVideo: true};
  if (m[1] === 'file' && videoUrl(m[2])) return {type: 'video', src: videoUrl(m[2]) + '#t=0.5', fromVideo: true};
  return null;
}
/** Chụp một khung hình (giây thứ 1 hoặc 10% thời lượng) làm ảnh bìa JPEG; không được thì trả null. */
async function captureFrame(source) {
  const video = document.createElement('video');
  const url = typeof source === 'string' ? source : URL.createObjectURL(source);
  const wait = (event, ms) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('timeout')), ms);
    video.addEventListener(event, () => { clearTimeout(timer); resolve(); }, {once: true});
    video.addEventListener('error', () => { clearTimeout(timer); reject(Error('video')); }, {once: true});
  });
  try {
    video.muted = true; video.playsInline = true; video.preload = 'auto';
    const loaded = wait('loadeddata', 20000);
    video.src = url;
    await loaded;
    const seeked = wait('seeked', 20000);
    video.currentTime = Math.min(1, (Number.isFinite(video.duration) ? video.duration : 2) * .1);
    await seeked;
    const w = video.videoWidth, h = video.videoHeight;
    if (!w || !h) return null;
    const scale = Math.min(1, 1280 / Math.max(w, h)), canvas = document.createElement('canvas');
    canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale);
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', .84));
    return blob && blob.size > 0 && blob.size <= IMAGE_UPLOAD_LIMIT ? blob : null;
  } catch { return null; }
  finally {
    if (typeof source !== 'string') URL.revokeObjectURL(url);
    video.removeAttribute('src'); video.load();
  }
}
/** Kiểm tra nhanh liên kết YouTube/Vimeo ở trình duyệt; máy chủ vẫn kiểm tra lại. */
export function looksLikeVideoLink(value) {
  try {
    const url = new URL(String(value || '').trim());
    return url.protocol === 'https:' && VIDEO_HOSTS.includes(url.hostname.toLowerCase());
  } catch { return false; }
}

/** Nén ảnh về cạnh dài ≤ 1600 px (JPEG) để tải nhanh và tiết kiệm R2. Nếu không nén được thì dùng ảnh gốc khi ≤ 5 MB. */
async function prepareImage(file) {
  if (!IMAGE_TYPES.includes(file.type)) throw Error('Chỉ nhận ảnh JPG, PNG hoặc WebP.');
  if (file.size > IMAGE_INPUT_LIMIT) throw Error('Ảnh quá lớn (tối đa 30 MB).');
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, IMAGE_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size <= 1.5 * 1024 * 1024) { bitmap.close?.(); return file; }
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); // PNG trong suốt → nền trắng
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.86));
    if (blob && blob.size > 0 && (blob.size < file.size || file.size > IMAGE_UPLOAD_LIMIT)) {
      if (blob.size > IMAGE_UPLOAD_LIMIT) throw Error('Ảnh vẫn quá lớn sau khi nén. Hãy chọn ảnh nhỏ hơn.');
      return blob;
    }
  } catch (error) {
    if (/quá lớn/.test(error.message)) throw error;
  }
  if (file.size > IMAGE_UPLOAD_LIMIT) throw Error('Ảnh vượt 5 MB và trình duyệt không nén được. Hãy chọn ảnh nhỏ hơn.');
  return file;
}

export function initNews({api, authHeaders, isAdmin, toast, uploadVideo = null, confirmFn = message => window.confirm(message)}) {
  const $ = id => document.getElementById(id);
  if (!$('page-news')) return {load: async () => {}, render: () => {}, home: () => {}};

  let posts = [];
  let shown = PAGE_SIZE;
  let current = null;                // bài đang mở ở chế độ đọc
  let editing = null;                // {id, imageId} khi đang sửa bài
  let pendingImage = null;           // tệp ảnh mới do giáo viên chọn
  let removeImage = false;
  let previewUrl = null;
  let videoDraft = [];               // video đính kèm trong khung đăng bài: tệp đã có / tệp chờ tải / liên kết

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const button = (className, text, onClick) => {
    const node = el('button', className, text);
    node.type = 'button';
    node.addEventListener('click', onClick);
    return node;
  };
  function thumb(post, className) {
    const box = el('span', 'news-thumb ' + className);
    const source = thumbSource(post);
    if (source) {
      if (source.type === 'img') {
        const img = document.createElement('img');
        img.src = source.src; img.alt = ''; img.loading = 'lazy'; img.decoding = 'async';
        img.referrerPolicy = 'no-referrer';
        img.addEventListener('error', () => { img.remove(); box.classList.add('no-image'); }, {once: true}); // ảnh ngoài lỗi: giữ nền hồng + nút ▶
        box.append(img);
      } else {
        const video = document.createElement('video'); // bài cũ chưa có ảnh bìa: hiện khung hình đầu của video
        video.muted = true; video.playsInline = true; video.preload = 'metadata'; video.src = source.src;
        video.setAttribute('aria-hidden', 'true'); video.tabIndex = -1;
        box.append(video);
      }
      if (source.fromVideo) box.append(el('span', 'news-play', '▶'));
    } else {
      box.classList.add('no-image');
      box.setAttribute('aria-hidden', 'true');
      box.textContent = post.videoCount > 0 ? '▶' : '✳';
    }
    return box;
  }
  /** Ảnh bấm được (ẩn khỏi trình đọc màn hình vì tiêu đề đã là liên kết). */
  function mediaButton(post, className) {
    const media = button('news-media', '', () => open(post.id));
    media.tabIndex = -1;
    media.setAttribute('aria-hidden', 'true');
    media.append(thumb(post, className));
    return media;
  }
  const titleLink = (post, tag = 'h3') => {
    const heading = el(tag, 'news-title');
    heading.append(button('news-link', post.title, () => open(post.id)));
    return heading;
  };

  function showView(view) {
    $('news-list-view').hidden = view !== 'list';
    $('news-detail-view').hidden = view !== 'detail';
    if (view === 'list') { // không để nội dung bài đã đóng/đã xóa nằm lại trong trang
      $('news-detail-title').textContent = '';
      $('news-detail-meta').textContent = '';
      $('news-detail-figure').replaceChildren();
      $('news-detail-body').replaceChildren();
      $('news-detail-videos').replaceChildren(); // cũng dừng video đang phát
    }
    window.scrollTo(0, 0);
  }

  function renderFeatured(post) {
    const box = $('news-featured');
    box.replaceChildren();
    if (!post) return;
    const body = el('div', 'news-featured-body');
    body.append(titleLink(post, 'h2'), el('p', 'news-meta', metaText(post)));
    if (post.summary) body.append(el('p', 'news-summary', post.summary));
    box.append(mediaButton(post, 'large'), body);
  }
  function renderHighlights(items) {
    const root = $('news-highlights');
    root.replaceChildren();
    for (const post of items) {
      const row = el('div', 'news-row');
      const text = el('div', 'news-row-text');
      text.append(titleLink(post, 'h3'), el('p', 'news-meta', formatNewsDate(post.date)));
      row.append(mediaButton(post, 'small'), text);
      root.append(row);
    }
    $('news-highlights-block').hidden = !items.length;
  }
  function renderGrid(items) {
    const root = $('news-grid');
    root.replaceChildren();
    for (const post of items.slice(0, shown)) {
      const card = el('article', 'card news-card');
      const body = el('div', 'news-card-body');
      body.append(titleLink(post, 'h3'), el('p', 'news-meta', metaText(post)));
      if (post.summary) body.append(el('p', 'news-summary', post.summary));
      card.append(mediaButton(post, 'card'), body);
      root.append(card);
    }
    $('news-more-block').hidden = items.length <= shown;
    $('news-older').hidden = !items.length;
    $('news-count').textContent = String(posts.length);
  }
  function renderList() {
    const {featured, highlights, rest} = layoutNews(posts);
    $('news-empty').hidden = posts.length > 0;
    $('news-top').hidden = !featured;
    renderFeatured(featured);
    renderHighlights(highlights);
    renderGrid(rest);
  }

  function renderAdminState() {
    const admin = isAdmin();
    $('news-admin').hidden = !admin;
    for (const id of ['news-edit', 'news-delete']) $(id).hidden = !admin || !current;
    if (!admin && editing) resetForm();
  }
  function render() {
    renderList();
    renderAdminState();
  }

  async function load() {
    try {
      const data = await api('/api/news');
      posts = Array.isArray(data.posts) ? data.posts : [];
      const select = $('news-category');
      const wanted = Array.isArray(data.categories) && data.categories.length ? data.categories : [];
      if (wanted.length && select.options.length !== wanted.length) {
        const previous = select.value;
        select.replaceChildren(...wanted.map(name => new Option(name, name)));
        if (wanted.includes(previous)) select.value = previous;
      }
      $('news-status').textContent = '';
    } catch (error) {
      posts = [];
      $('news-status').textContent = 'Không tải được tin tức: ' + error.message;
    }
    render();
  }

  function renderDetailVideos(post) {
    const root = $('news-detail-videos');
    root.replaceChildren();
    for (const item of videoItems(post)) {
      const figure = el('figure', 'news-video');
      if (item.kind === 'file') {
        const video = document.createElement('video');
        video.controls = true; video.preload = 'metadata'; video.playsInline = true;
        if (item.poster) { video.poster = item.poster; video.src = item.src; }
        else video.src = item.src + '#t=0.1'; // chưa có ảnh bìa: hiện khung hình đầu thay vì nền đen
        figure.append(video);
      } else {
        const frame = document.createElement('iframe');
        frame.src = item.src; frame.title = 'Video: ' + post.title; frame.loading = 'lazy';
        frame.allow = 'encrypted-media; picture-in-picture; fullscreen';
        frame.referrerPolicy = 'strict-origin-when-cross-origin'; frame.allowFullscreen = true;
        const box = el('div', 'news-embed');
        box.append(frame);
        figure.append(box);
      }
      root.append(figure);
    }
    root.hidden = !root.childElementCount;
  }

  async function open(id) {
    try {
      const post = await api('/api/news/' + encodeURIComponent(id));
      current = post;
      $('news-detail-title').textContent = post.title;
      $('news-detail-meta').textContent = metaText(post);
      const figure = $('news-detail-figure');
      figure.replaceChildren();
      const url = imageUrl(post.imageId);
      figure.hidden = !url;
      if (url) {
        const img = document.createElement('img');
        img.src = url; img.alt = post.title; img.decoding = 'async';
        figure.append(img);
      }
      $('news-detail-body').replaceChildren(...splitParagraphs(post.content).map(text => el('p', '', text)));
      renderDetailVideos(post);
      renderAdminState();
      showView('detail');
    } catch (error) {
      toast('Không mở được bài viết: ' + error.message, true);
    }
  }
  $('news-back').addEventListener('click', () => { current = null; renderAdminState(); showView('list'); });
  $('news-more').addEventListener('click', () => { shown += PAGE_SIZE; renderList(); });

  // ---------- Khung đăng / sửa bài (chỉ giáo viên) ----------
  const form = $('news-form');
  const status = $('news-form-status');
  const setStatus = text => { status.textContent = text; };
  const today = () => new Date().toLocaleDateString('sv-SE'); // YYYY-MM-DD theo giờ máy

  function clearPreview() {
    if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = null; }
    $('news-image-preview').removeAttribute('src');
    $('news-image-preview-box').hidden = true;
  }
  function resetForm() {
    form.reset();
    editing = null; pendingImage = null; removeImage = false;
    videoDraft = []; renderVideoDraft();
    clearPreview();
    $('news-date').value = today();
    $('news-form-heading').textContent = 'Đăng bài mới';
    $('news-submit').textContent = 'Đăng bài';
    $('news-cancel-edit').hidden = true;
    $('news-remove-image').hidden = true;
    setStatus('');
  }
  function showPreview(src) {
    $('news-image-preview').src = src;
    $('news-image-preview-box').hidden = false;
  }

  $('news-image').addEventListener('change', () => {
    const file = $('news-image').files?.[0];
    clearPreview();
    pendingImage = null;
    if (!file) return;
    if (!IMAGE_TYPES.includes(file.type)) { $('news-image').value = ''; return toast('Chỉ nhận ảnh JPG, PNG hoặc WebP.', true); }
    if (file.size > IMAGE_INPUT_LIMIT) { $('news-image').value = ''; return toast('Ảnh quá lớn (tối đa 30 MB).', true); }
    pendingImage = file;
    removeImage = false;
    previewUrl = URL.createObjectURL(file);
    showPreview(previewUrl);
    $('news-remove-image').hidden = false;
  });
  $('news-remove-image').addEventListener('click', () => {
    pendingImage = null;
    $('news-image').value = '';
    clearPreview();
    removeImage = Boolean(editing?.imageId);
    $('news-remove-image').hidden = true;
  });
  $('news-cancel-edit').addEventListener('click', resetForm);

  // ---------- Video đính kèm trong khung đăng bài ----------
  function renderVideoDraft() {
    const list = $('news-video-list');
    list.replaceChildren();
    videoDraft.forEach((item, index) => {
      const label = item.kind === 'pending' ? `${item.file.name} (${(item.file.size / 1048576).toFixed(1)} MB · chờ tải lên)`
        : item.kind === 'file' ? 'Video đã tải lên' : item.url;
      const row = el('li', 'news-video-row');
      row.append(el('span', 'news-video-name', (item.kind === 'link' ? '🔗 ' : '▶ ') + label));
      const remove = button('mini remove', 'Bỏ', () => { videoDraft.splice(index, 1); renderVideoDraft(); });
      remove.setAttribute('aria-label', 'Bỏ video: ' + label);
      row.append(remove);
      list.append(row);
    });
    list.hidden = !videoDraft.length;
  }
  function addVideoDraft(item) {
    if (videoDraft.length >= MAX_VIDEOS) { toast(`Mỗi bài chỉ đính kèm tối đa ${MAX_VIDEOS} video.`, true); return false; }
    videoDraft.push(item);
    renderVideoDraft();
    return true;
  }
  $('news-video-file').addEventListener('change', () => {
    const file = $('news-video-file').files?.[0];
    $('news-video-file').value = '';
    if (!file) return;
    if (!uploadVideo) return toast('Chưa bật tải video lên.', true);
    if (!VIDEO_TYPES.includes(file.type)) return toast('Chỉ nhận video MP4 hoặc WebM.', true);
    if (file.size < 1 || file.size > VIDEO_LIMIT) return toast('Mỗi video tối đa 300 MB.', true);
    addVideoDraft({kind: 'pending', file});
  });
  $('news-video-add-link').addEventListener('click', () => {
    const input = $('news-video-url');
    const value = input.value.trim();
    if (!value) return;
    if (!looksLikeVideoLink(value)) return toast('Chỉ nhận liên kết https của YouTube hoặc Vimeo.', true);
    if (addVideoDraft({kind: 'link', url: value})) input.value = '';
  });

  $('news-edit').addEventListener('click', () => {
    if (!current || !isAdmin()) return;
    resetForm();
    editing = {id: current.id, imageId: current.imageId || null};
    $('news-title').value = current.title;
    $('news-category').value = current.category;
    $('news-date').value = current.date;
    $('news-content').value = current.content;
    videoDraft = (current.videos || []).map(v => v.kind === 'file' ? {kind: 'file', id: v.id, posterId: v.posterId || null} : {kind: 'link', url: v.url});
    renderVideoDraft();
    $('news-form-heading').textContent = 'Sửa bài viết';
    $('news-submit').textContent = 'Lưu thay đổi';
    $('news-cancel-edit').hidden = false;
    const url = imageUrl(current.imageId);
    if (url) { showPreview(url); $('news-remove-image').hidden = false; }
    $('news-admin').open = true;
    $('news-admin').scrollIntoView({behavior: 'smooth', block: 'start'});
  });

  $('news-delete').addEventListener('click', async () => {
    if (!current || !isAdmin()) return;
    if (!confirmFn(`Xóa vĩnh viễn bài viết “${current.title}” cùng ảnh và video kèm theo?`)) return;
    try {
      await api('/api/news/' + encodeURIComponent(current.id), {method: 'DELETE', headers: authHeaders()});
      if (editing?.id === current.id) resetForm();
      current = null;
      await load();
      showView('list');
      toast('Đã xóa bài viết.');
    } catch (error) {
      toast(error.message, true);
    }
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!isAdmin()) return toast('Mở “Quyền giáo viên” ở góc trên và xác minh mật khẩu trước khi đăng bài.', true);
    if (!$('news-rights').checked) return toast('Cần xác nhận bạn có quyền đăng nội dung và hình ảnh.', true);
    const submit = $('news-submit');
    const payload = {
      title: $('news-title').value, category: $('news-category').value,
      date: $('news-date').value, content: $('news-content').value
    };
    submit.disabled = true;
    let uploadedId = null;
    const uploadedVideos = [], uploadedPosters = [];
    // Ảnh bìa là phần phụ: chụp/tải lỗi thì bỏ qua, không chặn việc đăng bài.
    const uploadPoster = async source => {
      try {
        const blob = await captureFrame(source);
        if (!blob) return null;
        const up = await api('/api/news/image', {method: 'POST', headers: authHeaders({'Content-Type': 'image/jpeg'}), body: blob});
        uploadedPosters.push(up.imageId);
        return up.imageId;
      } catch { return null; }
    };
    try {
      if (pendingImage) {
        setStatus('Đang xử lý ảnh…');
        const blob = await prepareImage(pendingImage);
        setStatus('Đang tải ảnh lên…');
        const uploaded = await api('/api/news/image', {method: 'POST', headers: authHeaders({'Content-Type': blob.type}), body: blob});
        uploadedId = uploaded.imageId;
        payload.imageId = uploadedId;
      } else if (editing) {
        payload.imageId = removeImage ? null : editing.imageId;
      }
      const total = videoDraft.filter(item => item.kind === 'pending').length;
      let done = 0;
      payload.videos = [];
      for (const item of videoDraft) {
        if (item.kind === 'pending') {
          done++;
          const prefix = total > 1 ? `Video ${done}/${total}: ` : '';
          setStatus(prefix + 'Đang tạo ảnh bìa video…');
          const posterId = await uploadPoster(item.file);
          const result = await uploadVideo(item.file, text => setStatus(prefix + text));
          uploadedVideos.push(result.id);
          payload.videos.push({kind: 'file', id: result.id, ...(posterId ? {posterId} : {})});
        } else if (item.kind === 'file') {
          let posterId = item.posterId || null;
          if (!posterId) { setStatus('Đang tạo ảnh bìa cho video đã đăng…'); posterId = await uploadPoster(videoUrl(item.id)); }
          payload.videos.push({kind: 'file', id: item.id, ...(posterId ? {posterId} : {})});
        }
        else payload.videos.push({kind: 'link', url: item.url});
      }
      setStatus(editing ? 'Đang lưu thay đổi…' : 'Đang đăng bài…');
      const headers = authHeaders({'Content-Type': 'application/json'});
      const saved = editing
        ? await api('/api/news/' + encodeURIComponent(editing.id), {method: 'PUT', headers, body: JSON.stringify(payload)})
        : await api('/api/news', {method: 'POST', headers, body: JSON.stringify(payload)});
      const wasEditing = Boolean(editing);
      resetForm();
      current = null;
      shown = PAGE_SIZE;
      await load();
      showView('list');
      toast(wasEditing ? 'Đã cập nhật bài viết.' : 'Đã đăng bài viết.');
      return saved;
    } catch (error) {
      setStatus('Lỗi: ' + error.message);
      toast(error.message, true);
      if (uploadedId) { // tránh để lại ảnh mồ côi trong R2
        try { await api('/api/news/image/' + encodeURIComponent(uploadedId), {method: 'DELETE', headers: authHeaders()}); } catch { /* bỏ qua */ }
      }
      for (const id of uploadedPosters) { // ảnh bìa mồ côi
        try { await api('/api/news/image/' + encodeURIComponent(id), {method: 'DELETE', headers: authHeaders()}); } catch { /* bỏ qua */ }
      }
      for (const id of uploadedVideos) { // tránh để lại video mồ côi trong R2
        try { await api('/api/news/video/' + encodeURIComponent(id), {method: 'DELETE', headers: authHeaders()}); } catch { /* bỏ qua */ }
      }
    } finally {
      submit.disabled = false;
    }
  });

  resetForm();
  /** Về danh sách tin (dùng khi bấm logo): đóng bài đang đọc, giữ nguyên bản nháp trong khung đăng bài. */
  function home() { current = null; renderAdminState(); showView('list'); }
  return {load, render, home};
}
