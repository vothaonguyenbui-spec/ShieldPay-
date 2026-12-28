'use strict';
/* Đăng ký, đăng nhập, hồ sơ cá nhân. Mô phỏng: tài khoản chỉ nằm trong bộ nhớ trang, tải lại là mất. */

class AccountPage {
  static AVATAR_COLORS = [
    { bg: 'linear-gradient(135deg, #F6A93A, #F7EC8D)', fg: '#102B53' },
    { bg: 'linear-gradient(135deg, #CEB5D4, #B0B3D6)', fg: '#102B53' },
    { bg: 'linear-gradient(135deg, #7D9FC0, #4E7AB1)', fg: '#FFFFFF' },
    { bg: 'linear-gradient(135deg, #8B6EC7, #5E84E2)', fg: '#FFFFFF' },
    { bg: 'linear-gradient(135deg, #9BBCAC, #77A39A)', fg: '#102B53' }
  ];

  account = null;   /* tài khoản đã đăng ký trong phiên này */
  user = null;      /* tài khoản đang đăng nhập (null = chưa đăng nhập) */

  constructor() {
    Ui.bindForm('loginForm', 'loginBtn', () => {

      var email = Ui.$('loginEmail').value.trim();
      var pass = Ui.$('loginPass').value;
      Ui.$('loginError').hidden = true;

      var ok = Ui.setError('loginEmail', !email ? 'Vui lòng nhập email.' : (Ui.isEmail(email) ? '' : 'Email chưa đúng định dạng.'));
      ok = Ui.setError('loginPass', pass ? '' : 'Vui lòng nhập mật khẩu.') && ok;
      if (!ok) { return; }

      Ui.setLoading(Ui.$('loginBtn'), true, 'Đang đăng nhập...');

      setTimeout(() => {
        Ui.setLoading(Ui.$('loginBtn'), false, 'Đăng nhập');

        if (this.account) {
          /* Đã có tài khoản trong phiên: kiểm tra đúng email và mật khẩu */
          if (this.account.email.toLowerCase() !== email.toLowerCase() || this.account.password !== pass) {
            Ui.showBox('loginError', 'Email hoặc mật khẩu không đúng.');
            return;
          }
        } else {
          /* Chưa có tài khoản nào: tạo tạm một tài khoản test từ email */
          if (pass.length < 6) {
            Ui.showBox('loginError', 'Mật khẩu cần ít nhất 6 ký tự (chế độ test).');
            return;
          }
          this.account = this.newAccount(this.nameFromEmail(email), email, pass, '');
        }

        this.signIn(this.account, 'Đăng nhập thành công.');
      }, 900);
    });

    Ui.bindForm('signupForm', 'signupBtn', () => {

      var name = Ui.$('suName').value.trim();
      var email = Ui.$('suEmail').value.trim();
      var pass = Ui.$('suPass').value;
      var confirm = Ui.$('suConfirm').value;
      Ui.$('signupError').hidden = true;

      var ok = Ui.setError('suName', name.length >= 2 ? '' : 'Vui lòng nhập họ và tên (ít nhất 2 ký tự).');
      ok = Ui.setError('suEmail', !email ? 'Vui lòng nhập email.' : (Ui.isEmail(email) ? '' : 'Email chưa đúng định dạng.')) && ok;
      ok = Ui.setError('suPass', this.passwordProblem(pass)) && ok;
      ok = Ui.setError('suConfirm', confirm === pass ? '' : 'Mật khẩu nhập lại chưa khớp.') && ok;
      ok = Ui.setError('suTerms', Ui.$('suTerms').checked ? '' : 'Bạn cần đồng ý với điều khoản để tiếp tục.') && ok;
      if (!ok) { return; }

      Ui.setLoading(Ui.$('signupBtn'), true, 'Đang tạo tài khoản...');

      setTimeout(() => {
        Ui.setLoading(Ui.$('signupBtn'), false, 'Tạo tài khoản');

        if (this.account && this.account.email.toLowerCase() === email.toLowerCase()) {
          Ui.showBox('signupError', 'Email này đã được đăng ký trong phiên này. Hãy đăng nhập.');
          return;
        }

        this.account = this.newAccount(name, email, pass, Ui.$('suInterest').value);
        this.signIn(this.account, 'Tạo tài khoản thành công.');
      }, 1000);
    });

    Ui.$('suPass').addEventListener('input', e => { this.showStrength(e.target.value); });

    Ui.$('forgot').addEventListener('click', () => { Ui.$('forgotMsg').hidden = false; });

    Ui.$('logoutBtn').addEventListener('click', () => this.signOut());

    Ui.$('pfBio').addEventListener('input', function () { Ui.$('bioCount').textContent = this.value.length; });

    /* Ảnh đại diện: chỉ xem trước trong trình duyệt, không tải lên đâu */
    Ui.$('avatarFile').addEventListener('change', (e) => {
      var file = e.target.files[0];
      if (!file) { return; }

      if (file.type.indexOf('image/') !== 0) {
        Ui.showStatus('avatarStatus', 'Vui lòng chọn một tệp ảnh.', true);
      } else if (file.size > 2 * 1024 * 1024) {
        Ui.showStatus('avatarStatus', 'Ảnh tối đa 2 MB.', true);
      } else {
        if (this.user.avatarUrl) { URL.revokeObjectURL(this.user.avatarUrl); }
        this.user.avatarUrl = URL.createObjectURL(file);
        this.refreshHeader();
        Ui.showStatus('avatarStatus', 'Đã đổi ảnh đại diện.');
      }

      e.target.value = '';
    });

    Ui.$('avatarClear').addEventListener('click', () => {
      if (this.user.avatarUrl) { URL.revokeObjectURL(this.user.avatarUrl); }
      this.user.avatarUrl = '';
      this.refreshHeader();
    });

    /* Lưu thông tin cá nhân */
    Ui.bindForm('profileForm', 'profileBtn', () => {

      var name = Ui.$('pfName').value.trim();
      var email = Ui.$('pfEmail').value.trim();
      var phone = Ui.$('pfPhone').value.replace(/\s/g, '');

      var ok = Ui.setError('pfName', name.length >= 2 ? '' : 'Vui lòng nhập họ và tên (ít nhất 2 ký tự).');
      ok = Ui.setError('pfEmail', Ui.isEmail(email) ? '' : 'Email chưa đúng định dạng.') && ok;
      ok = Ui.setError('pfPhone', (!phone || /^(\+84|0)\d{9,10}$/.test(phone)) ? '' : 'Số điện thoại chưa hợp lệ.') && ok;
      if (!ok) { return; }

      Ui.setLoading(Ui.$('profileBtn'), true, 'Đang lưu...');

      setTimeout(() => {
        Ui.setLoading(Ui.$('profileBtn'), false, 'Lưu thay đổi');

        this.user.name = name;
        this.user.email = email;
        this.user.phone = phone;
        this.user.city = Ui.$('pfCity').value.trim();
        this.user.bio = Ui.$('pfBio').value.trim();
        this.user.notifyRisk = Ui.$('ntRisk').checked;
        this.user.notifyNews = Ui.$('ntNews').checked;
        this.user.interests = [];

        document.querySelectorAll('input[name="interest"]:checked').forEach((box) => {
          this.user.interests.push(box.value);
        });

        this.refreshHeader();
        Ui.showStatus('infoStatus', 'Đã lưu thay đổi.');
      }, 600);
    });

    /* Đổi mật khẩu */
    Ui.bindForm('pwForm', 'pwBtn', () => {

      var current = Ui.$('pwCurrent').value;
      var next = Ui.$('pwNew').value;
      var confirm = Ui.$('pwConfirm').value;

      var ok = Ui.setError('pwCurrent', current === this.user.password ? '' : 'Mật khẩu hiện tại chưa đúng.');
      var problem = this.passwordProblem(next) || (next === current ? 'Mật khẩu mới cần khác mật khẩu cũ.' : '');
      ok = Ui.setError('pwNew', problem) && ok;
      ok = Ui.setError('pwConfirm', confirm === next ? '' : 'Mật khẩu nhập lại chưa khớp.') && ok;
      if (!ok) { return; }

      Ui.setLoading(Ui.$('pwBtn'), true, 'Đang cập nhật...');

      setTimeout(() => {
        Ui.setLoading(Ui.$('pwBtn'), false, 'Cập nhật mật khẩu');
        this.user.password = next;
        Ui.$('pwForm').reset();
        Ui.showStatus('pwStatus', 'Đã đổi mật khẩu.');
      }, 700);
    });

    /* Xóa tài khoản: hỏi xác nhận ngay trên trang (không dùng hộp thoại của trình duyệt) */
    Ui.$('deleteAsk').addEventListener('click', () => { Ui.$('deleteConfirm').hidden = false; });

    Ui.$('deleteNo').addEventListener('click', () => { Ui.$('deleteConfirm').hidden = true; });

    Ui.$('deleteYes').addEventListener('click', () => {
      if (this.user.avatarUrl) { URL.revokeObjectURL(this.user.avatarUrl); }
      this.account = null;
      Ui.$('deleteConfirm').hidden = true;
      this.signOut();
    });
  }

  passwordProblem(pw) {
    if (pw.length < 8) { return 'Mật khẩu cần ít nhất 8 ký tự.'; }
    if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) { return 'Mật khẩu cần có cả chữ và số.'; }
    return '';
  }

  passwordScore(pw) {
    var score = 0;
    if (pw.length >= 8) { score++; }
    if (pw.length >= 12) { score++; }
    if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) { score++; }
    if (/\d/.test(pw)) { score++; }
    if (/[^A-Za-z0-9]/.test(pw)) { score++; }
    return score;
  }

  showStrength(pw) {
    var score = pw ? this.passwordScore(pw) : 0;
    var fill = Ui.$('suStrengthFill');
    var text = Ui.$('suStrengthText');

    fill.style.width = (score / 5 * 100) + '%';

    if (!pw) {
      text.textContent = 'Độ mạnh';
    } else if (score <= 2) {
      fill.style.background = 'var(--bad)';
      text.textContent = 'Yếu';
    } else if (score === 3) {
      fill.style.background = 'var(--warn)';
      text.textContent = 'Trung bình';
    } else {
      fill.style.background = 'var(--ok)';
      text.textContent = 'Mạnh';
    }
  }

  firstName(fullName) {
    var parts = fullName.trim().split(/\s+/);
    return parts[parts.length - 1];
  }

  nameFromEmail(email) {
    var local = email.split('@')[0].replace(/[._-]+/g, ' ');
    return local.replace(/\b\w/g, (c) => { return c.toUpperCase(); });
  }

  newAccount(name, email, password, interest) {
    return {
      name: name,
      email: email,
      password: password,
      phone: '',
      city: '',
      bio: '',
      interests: interest ? [interest] : [],
      notifyRisk: true,
      notifyNews: false,
      avatarUrl: '',
      avatarColor: 0,
      joined: new Date()
    };
  }

  /* Đổi menu theo trạng thái đăng nhập */
  updateAuthUI() {
    Ui.$('navLogin').hidden = !!this.user;
    Ui.$('navProfile').hidden = !this.user;
    if (this.user) {
      this.paintAvatar(Ui.$('navAvatar'), this.user);
      Ui.$('navProfile').setAttribute('aria-label', 'Tài khoản của ' + this.user.name);
    }
  }

  resetAuthForms() {
    ['loginForm', 'signupForm', 'pwForm'].forEach((id) => { Ui.$(id).reset(); });

    document.querySelectorAll('.err').forEach((el) => { el.textContent = ''; });
    document.querySelectorAll('.invalid').forEach((el) => { el.classList.remove('invalid'); });
    Ui.$('loginError').hidden = true;
    Ui.$('signupError').hidden = true;
    this.showStrength('');
  }

  signIn(acc, message) {
    this.user = acc;
    this.resetAuthForms();

    SP.toast(message);

    this.updateAuthUI();
    Ui.go('profile');
  }

  signOut() {
    this.user = null;
    this.updateAuthUI();
    Ui.go('home');
  }

  paintAvatar(el, acc) {
    var color = AccountPage.AVATAR_COLORS[acc.avatarColor];

    if (acc.avatarUrl) {
      el.style.backgroundImage = 'url("' + acc.avatarUrl + '")';
      el.textContent = '';
    } else {
      el.style.backgroundImage = color.bg;
      el.style.color = color.fg;
      el.textContent = this.firstName(acc.name).charAt(0).toUpperCase();
    }
  }

  refreshHeader() {
    this.paintAvatar(Ui.$('avatarBig'), this.user);
    Ui.$('sideName').textContent = this.user.name;
    Ui.$('sideEmail').textContent = this.user.email;
    Ui.$('sideJoined').textContent = 'Thành viên từ ' + this.user.joined.toLocaleDateString('vi-VN');
    this.updateAuthUI();
  }

  buildSwatches() {
    var box = Ui.$('swatches');
    box.innerHTML = '';

    AccountPage.AVATAR_COLORS.forEach((color, index) => {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('aria-label', 'Màu ' + (index + 1));
      btn.style.background = color.bg;
      btn.className = index === this.user.avatarColor ? 'on' : '';

      btn.addEventListener('click', () => {
        if (this.user.avatarUrl) { URL.revokeObjectURL(this.user.avatarUrl); }
        this.user.avatarUrl = '';
        this.user.avatarColor = index;
        this.buildSwatches();
        this.refreshHeader();
      });

      box.appendChild(btn);
    });
  }

  renderProfile() {
    if (!this.user) { return; }

    this.refreshHeader();
    this.buildSwatches();

    Ui.$('pfName').value = this.user.name;
    Ui.$('pfEmail').value = this.user.email;
    Ui.$('pfPhone').value = this.user.phone;
    Ui.$('pfCity').value = this.user.city;
    Ui.$('pfBio').value = this.user.bio;
    Ui.$('bioCount').textContent = this.user.bio.length;
    Ui.$('ntRisk').checked = this.user.notifyRisk;
    Ui.$('ntNews').checked = this.user.notifyNews;

    document.querySelectorAll('input[name="interest"]').forEach((box) => {
      box.checked = this.user.interests.indexOf(box.value) > -1;
    });
  }
}

SP.account = new AccountPage();
