import { useEffect, useState } from 'react';
import HealthStatus from '../components/HealthStatus.jsx';
import { getApiHealth } from '../services/healthService.js';

export default function CatalogPage() {
  const [health, setHealth] = useState({ state: 'loading', message: 'Перевіряємо зв’язок із сервером…' });

  useEffect(() => {
    const controller = new AbortController();

    getApiHealth(controller.signal)
      .then(() => setHealth({ state: 'online', message: 'Сервер доступний' }))
      .catch((error) => {
        if (error.name !== 'AbortError') {
          setHealth({ state: 'offline', message: 'Не вдалося підключитися до сервера' });
        }
      });

    return () => controller.abort();
  }, []);

  return (
    <main className="page-shell">
      <header className="page-header">
        <a className="brand" href="/" aria-label="CourseHub — головна">
          <span className="brand__mark" aria-hidden="true">C</span>
          <span>Course<span className="brand__accent">Hub</span></span>
        </a>
        <span className="page-header__label">Каталог навчання</span>
      </header>

      <section className="catalog" aria-labelledby="catalog-title">
        <p className="eyebrow">Навчайся з цікавістю</p>
        <h1 id="catalog-title">Знайди свій наступний курс</h1>
        <p className="catalog__intro">
          Гуртки та курси, щоб відкривати нове, розвивати навички й зустрічати однодумців.
        </p>

        <div className="catalog-card">
          <div className="catalog-card__icon" aria-hidden="true">✦</div>
          <div>
            <h2>Каталог готується</h2>
            <p>Незабаром тут з’являться доступні гуртки та курси.</p>
          </div>
        </div>

        <div className="connection">
          <span className="connection__label">Зв’язок із CourseHub API</span>
          <HealthStatus state={health.state} message={health.message} />
        </div>
      </section>

      <footer className="page-footer">Відкривай можливості разом із CourseHub</footer>
    </main>
  );
}
