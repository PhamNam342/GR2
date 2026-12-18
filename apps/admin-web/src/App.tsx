import { useEffect } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import './App.css';
import LoginPage from './pages/LoginPage';
import AdminLayout from './components/AdminLayout/AdminLayout';
import TripsPage from './pages/TripsPage';
import CreateTripPage from './pages/CreateTripPage';
import SheetConfirmPage from './pages/SheetConfirmPage';
import ReviewTripPage from './pages/ReviewTripPage';
import ManualEntryPage from './pages/ManualEntryPage';
import TripDetailPage from './pages/TripDetailPage';
import BusesPage from './pages/BusesPage';
import { CreateTripWizardProvider } from './features/create-trip/CreateTripWizardProvider';

const buses = [
  { id: 'BUS01', guide: 'Nguyễn Hà', progress: 82 },
  { id: 'BUS02', guide: 'Lê Lan', progress: 71 },
  { id: 'BUS03', guide: 'Bùi Thảo', progress: 52 },
];

const steps = [
  { title: 'Tạo Trip', text: 'Nhập từ Google Sheet hoặc thủ công, gán Guide cho từng xe.' },
  { title: 'Mở Round', text: 'Chọn lượt điểm danh cần chạy, hệ thống nạp danh sách hành khách.' },
  { title: 'Điểm danh', text: 'Guide điểm danh trên điện thoại, cả đoàn thấy thay đổi ngay.' },
  { title: 'Đóng Round', text: 'Kết quả và nhật ký được lưu lại để thống kê.' },
];

function LandingPage() {
  useEffect(() => {
    const elements = document.querySelectorAll<HTMLElement>('[data-reveal]');
    const observer = new IntersectionObserver(
      entries => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -32px 0px' },
    );

    elements.forEach(element => observer.observe(element));
    return () => observer.disconnect();
  }, []);

  return (
    <div className="site-shell" id="top">
      <header className="site-header">
        <a className="brand" href="#top" aria-label="Tour Attendance, về đầu trang">
          <span className="brand-mark" aria-hidden="true">
            <span />
          </span>
          <span>
            Tour <b>Attendance</b>
          </span>
        </a>
        <nav className="main-nav" aria-label="Điều hướng chính">
          <a href="#features">Tính năng</a>
          <a href="#how-it-works">Cách hoạt động</a>
          <a href="#contact">Liên hệ</a>
        </nav>
        <a className="button button-primary button-small" href="/login">
          Đăng nhập <span aria-hidden="true">↗</span>
        </a>
      </header>

      <main>
        <section className="hero section-wrap">
          <div className="hero-copy" data-reveal>
            <span className="eyebrow">
              <span className="live-dot" /> Điểm danh tour theo thời gian thực
            </span>
            <h1>
              Điểm danh mọi xe trong chuyến, <span>kể cả khi mất mạng</span>
            </h1>
            <p className="hero-description">
              Admin tạo Trip trên web hoặc Google Sheets. Guide điểm danh trên điện thoại, và cả
              đoàn cùng thấy thay đổi gần như ngay lập tức.
            </p>
            <div className="hero-actions">
              <a className="button button-primary" href="/login">
                Đăng nhập để bắt đầu <span aria-hidden="true">→</span>
              </a>
              <a className="button button-secondary" href="#how-it-works">
                Xem cách hoạt động
              </a>
            </div>
            <div className="hero-proof">
              <div className="avatar-stack" aria-hidden="true">
                <i>H</i>
                <i>L</i>
                <i>T</i>
              </div>
              <span>Dành cho điều hành viên &amp; hướng dẫn viên</span>
            </div>
          </div>

          <div
            className="hero-visual"
            data-reveal
            data-delay="1"
            aria-label="Bản xem trước tiến độ điểm danh"
            role="img"
          >
            <div className="visual-orbit orbit-one" />
            <div className="visual-orbit orbit-two" />
            <div className="float-chip chip-live">
              <span className="live-dot" /> Đang đồng bộ
            </div>
            <div className="attendance-card">
              <div className="card-heading">
                <div>
                  <span className="card-kicker">CHUYẾN ĐANG DIỄN RA</span>
                  <h3>
                    Hà Nội – Hạ Long <span>3 ngày</span>
                  </h3>
                </div>
                <span className="round-pill">Round 2</span>
              </div>
              <div className="progress-summary">
                <div>
                  <strong>18</strong>
                  <span> / 20 khách đã điểm danh</span>
                </div>
                <span className="progress-percent">90%</span>
              </div>
              <div className="overall-progress">
                <span />
              </div>
              <div className="bus-list">
                {buses.map(bus => (
                  <div className="bus-row" key={bus.id}>
                    <div className="bus-icon" aria-hidden="true">
                      ▰
                    </div>
                    <div className="bus-info">
                      <div className="bus-label">
                        <strong>{bus.id}</strong>
                        <span>{bus.guide}</span>
                      </div>
                      <div className="bus-progress">
                        <span style={{ width: `${bus.progress}%` }} />
                      </div>
                    </div>
                    <span className="bus-count">{Math.round(bus.progress * 0.2)}/20</span>
                  </div>
                ))}
              </div>
              <div className="card-footer">
                <span className="online-pulse" /> Dữ liệu vừa được cập nhật <span>09:42:18</span>
              </div>
            </div>
            <div className="float-chip chip-check">
              <span className="check-icon">✓</span>
              <span>
                <b>Đã đồng bộ</b>
                <small>3 xe đang hoạt động</small>
              </span>
            </div>
            <span className="visual-spark spark-one">✦</span>
            <span className="visual-spark spark-two">✳</span>
          </div>
        </section>

        <section className="trust-strip" aria-label="Điểm nổi bật">
          <div className="trust-inner">
            <span>THEO DÕI TẬP TRUNG</span>
            <i />
            <span>CẬP NHẬT THỜI GIAN THỰC</span>
            <i />
            <span>HOẠT ĐỘNG CẢ KHI OFFLINE</span>
            <i />
            <span>SẴN SÀNG CHO MỌI CHUYẾN ĐI</span>
          </div>
        </section>

        <section className="features section-wrap" id="features">
          <div className="section-intro" data-reveal>
            <span className="eyebrow">MỘT NỀN TẢNG, CẢ ĐOÀN CÙNG RÕ</span>
            <h2>
              Mỗi xe một Guide,
              <br />
              cả Trip trong tầm nhìn.
            </h2>
            <p>
              Từ danh sách hành khách đến lượt điểm danh cuối cùng — thông tin luôn nằm đúng nơi bạn
              cần.
            </p>
          </div>

          <div className="feature-row" data-reveal>
            <div className="feature-copy">
              <span className="feature-number">01 / PHÂN CÔNG RÕ RÀNG</span>
              <h3>
                Mỗi xe một Guide,
                <br />
                cả Trip trong tầm nhìn
              </h3>
              <p>
                Mỗi xe trong từng Round có Guide riêng chịu trách nhiệm điểm danh. Mọi Guide đều xem
                được tiến độ của toàn bộ Trip.
              </p>
              <a href="/login" className="text-link">
                Khám phá bảng điều hành <span>→</span>
              </a>
            </div>
            <div className="feature-panel assignment-panel">
              <div className="panel-title">
                <span>Phân công theo từng Round</span>
                <span className="table-menu">•••</span>
              </div>
              <div className="assignment-table">
                <div className="assignment-head">
                  <span>XE</span>
                  <span>ROUND 1</span>
                  <span>ROUND 2</span>
                  <span>ROUND 3</span>
                </div>
                {[
                  ['BUS01', 'Trần Minh', 'Nguyễn Hà', 'Võ Khánh'],
                  ['BUS02', 'Lê Lan', 'Lê Lan', 'Đỗ Quân'],
                  ['BUS03', 'Phạm Hùng', 'Bùi Thảo', 'Phạm Hùng'],
                ].map(row => (
                  <div className="assignment-row" key={row[0]}>
                    <b>{row[0]}</b>
                    {row.slice(1).map((name, index) => (
                      <span key={`${row[0]}-${index}`}>
                        <i>{name.charAt(0)}</i>
                        {name}
                      </span>
                    ))}
                  </div>
                ))}
              </div>
              <div className="panel-note">
                <span className="mini-check">✓</span> Phân công đã được lưu
              </div>
            </div>
          </div>

          <div className="feature-row feature-row-reverse" data-reveal>
            <div className="feature-copy">
              <span className="feature-number">02 / KHÔNG GIÁN ĐOẠN</span>
              <h3>Mất mạng vẫn điểm danh được</h3>
              <p>
                Thao tác được giữ trên máy và tự gửi lại khi có mạng. Mỗi thay đổi có mã riêng, hạn
                chế ghi trùng.
              </p>
              <a href="/login" className="text-link">
                Tìm hiểu về đồng bộ <span>→</span>
              </a>
            </div>
            <div className="feature-panel offline-panel">
              <div className="offline-banner">
                <span className="offline-icon">⌁</span>
                <span>
                  <b>Đang ngoại tuyến</b>
                  <small>3 thay đổi chờ đồng bộ</small>
                </span>
                <span className="syncing">ĐANG LƯU</span>
              </div>
              <div className="guest-row">
                <div className="guest-avatar avatar-peach">Đ</div>
                <div className="guest-name">
                  <b>Đinh Thu Lan</b>
                  <small>BUS01 · Round 2</small>
                </div>
                <span className="status status-present">Có mặt</span>
              </div>
              <div className="guest-row">
                <div className="guest-avatar avatar-blue">M</div>
                <div className="guest-name">
                  <b>Mai Quốc Việt</b>
                  <small>BUS02 · Round 2</small>
                </div>
                <span className="status status-absent">Vắng</span>
              </div>
              <div className="guest-row">
                <div className="guest-avatar avatar-violet">P</div>
                <div className="guest-name">
                  <b>Phạm Thu Dung</b>
                  <small>BUS03 · Round 2</small>
                </div>
                <span className="status status-present">Có mặt</span>
              </div>
              <div className="device-caption">
                <span>◉</span> Lưu an toàn trên thiết bị
              </div>
            </div>
          </div>

          <div className="feature-row" data-reveal>
            <div className="feature-copy">
              <span className="feature-number">03 / DỮ LIỆU LUÔN LIỀN MẠCH</span>
              <h3>
                Quản lý trên web
                <br />
                hoặc Google Sheets
              </h3>
              <p>
                Admin nhập danh sách từ Sheet hoặc thủ công. Thay đổi ở Sheet và ứng dụng luôn khớp
                nhau.
              </p>
              <a href="/login" className="text-link">
                Quản lý hành khách <span>→</span>
              </a>
            </div>
            <div className="feature-panel people-panel">
              <div className="panel-title">
                <div>
                  <span className="people-icon">▦</span>
                  <span>Danh sách hành khách</span>
                </div>
                <span className="sheet-badge">
                  <span>▤</span> Google Sheets
                </span>
              </div>
              <div className="people-table">
                <div className="people-head">
                  <span>MÃ</span>
                  <span>HỌ VÀ TÊN</span>
                  <span>XE</span>
                </div>
                {[
                  ['P001', 'Nguyễn Văn An', 'BUS01'],
                  ['P002', 'Trần Thị Bình', 'BUS01'],
                  ['P003', 'Lê Hoàng Cường', 'BUS02'],
                  ['P004', 'Phạm Thu Dung', 'BUS02'],
                ].map(row => (
                  <div className="people-row" key={row[0]}>
                    <span>{row[0]}</span>
                    <b>{row[1]}</b>
                    <span className="vehicle-tag">{row[2]}</span>
                  </div>
                ))}
              </div>
              <div className="people-foot">
                <span>20 hành khách</span>
                <span>
                  <i /> Đồng bộ vừa xong
                </span>
              </div>
            </div>
          </div>
        </section>

        <section className="process-section" id="how-it-works">
          <div className="process-inner section-wrap">
            <div className="process-heading" data-reveal>
              <span className="eyebrow">BẮT ĐẦU THẬT ĐƠN GIẢN</span>
              <h2>
                Từ tạo Trip đến lưu kết quả
                <br />
                trong 4 bước.
              </h2>
              <p>Một quy trình rõ ràng cho admin và từng hướng dẫn viên.</p>
            </div>
            <div className="steps-grid">
              {steps.map((step, index) => (
                <article
                  className="step-card"
                  data-reveal
                  data-delay={index % 2 ? '1' : undefined}
                  key={step.title}
                >
                  <div className="step-top">
                    <span className="step-index">0{index + 1}</span>
                    <span className="step-line" />
                  </div>
                  <h3>{step.title}</h3>
                  <p>{step.text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="cta-section" id="contact">
          <div className="cta-inner section-wrap" data-reveal>
            <div className="cta-orb" />
            <div className="cta-copy">
              <span className="eyebrow">SẴN SÀNG CHO CHUYẾN ĐI TIẾP THEO?</span>
              <h2>
                Cả đoàn cùng cập nhật.
                <br />
                <span>Admin an tâm điều hành.</span>
              </h2>
              <p>Đăng nhập bằng tài khoản Admin hoặc Guide được cấp để bắt đầu.</p>
            </div>
            <a className="button button-light" href="/login">
              Đăng nhập hệ thống <span>→</span>
            </a>
            <div className="cta-decoration" aria-hidden="true">
              TA<span>✳</span>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="footer-main section-wrap">
          <div className="footer-brand">
            <a className="brand" href="#top">
              <span className="brand-mark" aria-hidden="true">
                <span />
              </span>
              <span>
                Tour <b>Attendance</b>
              </span>
            </a>
            <p>
              Mỗi chuyến đi trọn vẹn,
              <br />
              mỗi hành khách đều được ghi nhận.
            </p>
          </div>
          <div className="footer-links">
            <div>
              <b>SẢN PHẨM</b>
              <a href="#features">Tính năng</a>
              <a href="#how-it-works">Cách hoạt động</a>
            </div>
            <div>
              <b>HỖ TRỢ</b>
              <a href="mailto:support@tourattendance.vn">Liên hệ hỗ trợ</a>
              <a href="/login">Đăng nhập</a>
            </div>
            <div>
              <b>LIÊN HỆ</b>
              <a href="mailto:hello@tourattendance.vn">hello@tourattendance.vn</a>
              <span>Hà Nội, Việt Nam</span>
            </div>
          </div>
        </div>
        <div className="footer-bottom section-wrap">
          <span>© 2026 Tour Attendance. Bảo lưu mọi quyền.</span>
          <div>
            <a href="#contact">Quyền riêng tư</a>
            <a href="#contact">Điều khoản sử dụng</a>
            <span>Thiết kế cho những hành trình tốt đẹp.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        {/* Admin routes with sidebar + topbar layout */}
        <Route element={<AdminLayout />}>
          <Route path="/trips" element={<TripsPage />} />
          {/* Tạo Trip: 3 bước dùng chung dữ liệu wizard, chưa ghi DB tới bước cuối */}
          <Route path="/trips/create" element={<CreateTripWizardProvider />}>
            <Route index element={<CreateTripPage />} />
            <Route path="sheet" element={<SheetConfirmPage />} />
            <Route path="manual" element={<ManualEntryPage />} />
            <Route path="review" element={<ReviewTripPage />} />
          </Route>
          <Route path="/trips/:tripId" element={<TripDetailPage />} />
          <Route path="/buses" element={<BusesPage />} />
        </Route>
        <Route path="*" element={<LandingPage />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
