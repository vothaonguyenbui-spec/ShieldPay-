'use strict';

/* Đổi những gì đã tra và người mua đã trả lời thành dấu hiệu để máy chủ chấm điểm.
 * Không có số điểm nào ở đây; điểm nằm trong rules.json của máy chủ.
 *
 * view = { kind: 'stock' | 'preorder', search, self_search, self_check, ai, refused, code, name, listing: [ảnh], check: [ảnh] }
 *   search, ai   trạng thái tra: 'ok' | 'off' | 'key' | 'limit' | 'error'
 *   self_search  'none' | 'other' | 'promo' | null: người mua tự tìm ảnh rao bán bằng Google Hình ảnh thấy gì
 *   self_check   'none' | 'other' | null: tự tìm ảnh check thấy gì
 *   code         'right' | 'wrong' | null      name  'right' | 'other' | 'none' | null
 * Mỗi ảnh hay khung hình video:
 *   pages        [{ answer: null | 'other' | 'own' | 'promo' | 'wrong' }], các trang có ảnh này
 *   score        0..1 từ máy dò AI, hoặc null       mark  'created' | 'edited' | null, tệp tự khai
 *   look         { kind: 'real' | 'promo' | 'screen', ai_label } hoặc null       stamp  'other' nếu người mua nói tên in trên ảnh là của người khác
 *   same_frame   'maybe' | 'yes' | null       still  true nếu là video đứng yên
 *   video        khác null nếu là khung hình của video
 */
globalThis.ShieldPayImageSignals = (() => {

  const AI_LIKELY = 0.8;            // dưới mức này không tính; xem ghi chú nghiên cứu, mục Q

  const answered = (shot, answer) => shot.pages.some(p => p.answer === answer);
  const waiting = shot => shot.pages.some(p => !p.answer);
  const guessed = shot => shot.score >= AI_LIKELY || Boolean(shot.look?.ai_label);

  // Ảnh có tờ giấy viết riêng cho người mua thì không thể nằm sẵn trên trang của hãng hay của người khác.
  const taken = shot => answered(shot, 'other') || answered(shot, 'promo');

  // Ảnh check còn một điểm đáng ngờ thì chưa làm bằng chứng được.
  function proven({ code, name, check, self_check }) {
    return check.length > 0 && code === 'right' && name === 'right' && self_check !== 'other'
      && !check.some(s => taken(s) || waiting(s) || s.mark || guessed(s) || s.still || ['yes', 'maybe'].includes(s.same_frame));
  }

  function build(view) {
    const { kind, listing, check } = view;
    const proof = proven(view);
    const others = view.self_search === 'other' || listing.some(s => answered(s, 'other') || s.stamp === 'other');
    const stock = kind === 'stock';
    const promo = s => view.self_search === 'promo' || s.look?.kind === 'promo' || answered(s, 'promo');

    const yes = {
      taken_photo: stock && others && !proof,
      borrowed_photo: others && (!stock || proof),
      // Hàng đặt trước dùng ảnh của hãng là bình thường, nên ảnh rao bán trùng trên mạng chưa nói lên gì.
      seen_elsewhere: check.some(waiting) || stock && !others && listing.some(waiting),
      // Áp phích do AI tạo đã tính ở dấu hiệu AI, không tính thêm lần nữa ở đây.
      promo_only: stock && !check.length && listing.length > 0 && listing.every(s => promo(s) && s.mark !== 'created' && !guessed(s)),
      ai_file: listing.some(s => s.mark === 'created'),
      ai_guess: listing.some(guessed),
      check_taken: view.self_check === 'other' || check.some(taken),
      check_ai_file: check.some(s => s.mark === 'created'),
      check_ai_guess: check.some(guessed),
      check_pasted: check.some(s => s.same_frame === 'yes'),
      check_same_frame: check.some(s => s.same_frame === 'maybe'),
      check_wrong_name: view.name === 'other',
      check_wrong_code: view.code === 'wrong',
      check_still: check.some(s => s.still),
      refused: view.refused,
    };
    if (!stock) { delete yes.taken_photo; delete yes.promo_only; }

    const all = [...listing, ...check];
    const searched = view.search === 'ok';
    const seen = {
      // Mới tra được vài ảnh thì chưa gọi là đã tra. Trang đã thấy vẫn làm bằng chứng được, nên ghi riêng.
      web: searched || Boolean(view.self_search) && (!check.length || Boolean(view.self_check)),
      pages: all.some(s => s.pages.length),
      ai: view.ai === 'ok' || all.some(guessed),
      proof,
      file: true,
      look: listing.some(s => s.look || s.stamp),
      check: check.length > 0,
      asked: view.refused,
    };
    // Phải xem rồi thì câu "không có" mới có nghĩa. Chưa xem thì ghi là chưa đọc được.
    const looked = {
      taken_photo: seen.web, borrowed_photo: seen.web,
      seen_elsewhere: seen.web && (stock || !listing.some(waiting)),
      promo_only: seen.look, ai_file: true, ai_guess: seen.ai,
      check_taken: seen.check && (searched || Boolean(view.self_check)), check_ai_file: seen.check, check_ai_guess: seen.check && seen.ai,
      check_pasted: seen.check, check_same_frame: seen.check, check_still: check.some(s => s.video),
      check_wrong_name: view.name === 'right', check_wrong_code: view.code === 'right',
      refused: false,
    };
    const state = (id, on) => on ? 'yes' : looked[id] ? 'no' : 'unreadable';
    return {
      photos: Object.fromEntries(Object.entries(seen).map(([name, ok]) => [name, ok ? 'ok' : 'missing'])),
      signals: Object.fromEntries(Object.entries(yes).map(([id, on]) => [id, { state: state(id, on) }])),
    };
  }

  return { build, AI_LIKELY };
})();
