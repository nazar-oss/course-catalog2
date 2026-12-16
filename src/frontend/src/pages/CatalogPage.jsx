import { useEffect, useState } from 'react';
import HealthStatus from '../components/HealthStatus.jsx';
import { createCourse, deleteCourse, getCourses, updateCourse } from '../services/courseService.js';
import { getApiHealth } from '../services/healthService.js';
import { sortCoursesByName } from '../utils/sortCourses.js';

const API_BASE_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/$/, '');

const QUICK_RAG_QUESTIONS = [
  'Які гуртки є по суботах?',
  'Де можна навчитися програмуванню або робототехніці?',
  'Які заняття є для творчості та малювання?',
  'Чи є у вас курси з кулінарії або водіння?',
];

const QUICK_AGENT_TASKS = [
  'Додай курс фотографії по суботах з 14:00 до 16:00, якщо такого ще немає',
  'Перевір, чи є в каталозі гурток робототехніки; якщо немає — створи «Робототехніка» з розкладом «Субота, 12:00–14:00»',
  'Яка сьогодні дата та які гуртки є для малювання?',
  'Створи гурток без назви',
];

function formatAgentAction(rawAction) {
  if (rawAction.startsWith('get_today()')) {
    const datePart = rawAction.split('->')[1]?.trim() || '';
    return {
      label: 'Перевірено поточну дату',
      detail: datePart || rawAction,
      tone: 'neutral',
    };
  }
  if (rawAction.startsWith('search_courses(')) {
    const query = rawAction.slice('search_courses('.length, -1);
    return {
      label: 'Пошук схожих курсів у каталозі',
      detail: `Запит: «${query}»`,
      tone: 'info',
    };
  }
  if (rawAction.startsWith('create_course(')) {
    const title = rawAction.slice('create_course('.length, -1);
    return {
      label: 'Створення нового запису в каталозі',
      detail: title === 'empty' ? 'Порожня назва' : `«${title}»`,
      tone: 'success',
    };
  }
  return {
    label: 'Виклик інструмента',
    detail: rawAction,
    tone: 'neutral',
  };
}

function ClockIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <polyline points="12 7 12 12 15 14" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <line x1="20" y1="20" x2="16.2" y2="16.2" />
    </svg>
  );
}

function LayersIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polygon points="12 3 2 8.5 12 14 22 8.5 12 3" />
      <polyline points="2 13.5 12 19 22 13.5" />
    </svg>
  );
}

export default function CatalogPage() {
  const [health, setHealth] = useState({ state: 'loading', message: 'Перевіряємо зв’язок із сервером…' });
  const [courses, setCourses] = useState([]);
  const [coursesState, setCoursesState] = useState('loading');
  const [form, setForm] = useState({ name: '', description: '', schedule: '' });
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [editingCourse, setEditingCourse] = useState(null);
  const [deletingCourseId, setDeletingCourseId] = useState(null);
  const [deleteError, setDeleteError] = useState('');

  const [aiAnnouncement, setAiAnnouncement] = useState(null);
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [aiError, setAiError] = useState('');

  const [aiMode, setAiMode] = useState('agent');
  const [ragQuestion, setRagQuestion] = useState(QUICK_AGENT_TASKS[0]);
  const [isAskingRag, setIsAskingRag] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [ragError, setRagError] = useState('');
  const [ragResult, setRagResult] = useState(null);

  const [courseToDelete, setCourseToDelete] = useState(null);
  const [toasts, setToasts] = useState([]);

  const sortedCourses = sortCoursesByName(courses);

  function addToast(message, type = 'info') {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4000);
  }

  useEffect(() => {
    if (!isAskingRag) {
      return undefined;
    }
    const startedAt = Date.now();
    setElapsedSeconds(0);
    const timerId = setInterval(() => {
      setElapsedSeconds((Date.now() - startedAt) / 1000);
    }, 100);
    return () => clearInterval(timerId);
  }, [isAskingRag]);

  useEffect(() => {
    const controller = new AbortController();

    getCourses(controller.signal)
      .then((loadedCourses) => {
        setCourses(loadedCourses);
        setCoursesState('loaded');
      })
      .catch((error) => {
        if (error.name !== 'AbortError') {
          setCoursesState('error');
        }
      });

    getApiHealth(controller.signal)
      .then(() => setHealth({ state: 'online', message: 'Сервер доступний' }))
      .catch((error) => {
        if (error.name !== 'AbortError') {
          setHealth({ state: 'offline', message: 'Не вдалося підключитися до сервера' });
        }
      });

    return () => controller.abort();
  }, []);

  function handleSwitchAiMode(nextMode) {
    setAiMode(nextMode);
    setRagError('');
    setRagResult(null);
    setRagQuestion(nextMode === 'agent' ? QUICK_AGENT_TASKS[0] : QUICK_RAG_QUESTIONS[0]);
  }

  function handleEdit(course) {
    setEditingCourse(course);
    setForm({
      name: course.name,
      description: course.description || '',
      schedule: course.schedule || '',
    });
    setFormError('');
    setAiAnnouncement(null);
    setAiError('');
  }

  function handleCancelEdit() {
    setEditingCourse(null);
    setForm({ name: '', description: '', schedule: '' });
    setFormError('');
    setAiAnnouncement(null);
    setAiError('');
  }

  async function handleGenerateAi() {
    setAiError('');

    if (!form.name.trim() || !form.description.trim()) {
      setAiError('Введіть назву та опис гуртка перед генерацією анонсу.');
      return;
    }

    setIsGeneratingAi(true);

    try {
      const response = await fetch(`${API_BASE_URL}/api/ai/announcement`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: form.name.trim(),
          description: form.description.trim(),
        }),
      });

      const payload = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(payload.message || 'Функція генерації тимчасово недоступна, спробуйте пізніше');
      }

      setAiAnnouncement({
        headline: payload.headline || '',
        announcement: payload.announcement || '',
      });
      addToast('Анонс гуртка сформовано', 'success');
    } catch (error) {
      setAiError(error.message || 'Функція генерації тимчасово недоступна, спробуйте пізніше');
    } finally {
      setIsGeneratingAi(false);
    }
  }

  function handleApplyAiToDescription() {
    if (!aiAnnouncement) {
      return;
    }

    const combinedText = `${aiAnnouncement.headline.trim()} — ${aiAnnouncement.announcement.trim()}`
      .replace(/^\s*—\s*|\s*—\s*$/g, '')
      .slice(0, 500);

    setForm((currentForm) => ({
      ...currentForm,
      description: combinedText,
    }));
    addToast('Анонс підставлено в опис курсу', 'info');
  }

  async function handleAskRag(event, presetQuestion = null) {
    if (event) {
      event.preventDefault();
    }

    const questionText = (presetQuestion ?? ragQuestion).trim();
    if (!questionText) {
      setRagError('Введіть запитання або завдання для помічника.');
      return;
    }

    if (presetQuestion) {
      setRagQuestion(presetQuestion);
    }

    setRagError('');
    setRagResult(null);
    setIsAskingRag(true);
    const requestStart = performance.now();

    try {
      if (aiMode === 'agent') {
        const response = await fetch(`${API_BASE_URL}/api/ai/agent`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ text: questionText }),
        });

        const payload = await response.json().catch(() => ({}));

        if (!response.ok) {
          throw new Error(payload.message || 'Помічник тимчасово недоступний');
        }

        const durationSec = ((performance.now() - requestStart) / 1000).toFixed(1);
        const actions = Array.isArray(payload.actions) ? payload.actions : [];

        setRagResult({
          mode: 'agent',
          question: questionText,
          answer: payload.answer || '',
          sources: [],
          actions,
          durationSec,
        });

        if (actions.some((action) => action.startsWith('create_course('))) {
          const refreshedCourses = await getCourses();
          setCourses(refreshedCourses);
          setCoursesState('loaded');
          addToast('Каталог курсів оновлено', 'success');
        }
        return;
      }

      const response = await fetch(`${API_BASE_URL}/api/ai/ask`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ question: questionText }),
      });

      const payload = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(payload.message || 'Помічник тимчасово недоступний');
      }

      const durationSec = ((performance.now() - requestStart) / 1000).toFixed(1);
      setRagResult({
        mode: 'rag',
        question: questionText,
        answer: payload.answer || '',
        sources: Array.isArray(payload.sources) ? payload.sources : [],
        actions: [],
        durationSec,
      });
    } catch (error) {
      const msg = error.message || 'Помічник тимчасово недоступний';
      setRagError(msg);
      addToast(msg, 'error');
    } finally {
      setIsAskingRag(false);
    }
  }

  async function confirmDeleteCourse() {
    if (!courseToDelete) {
      return;
    }

    const target = courseToDelete;
    setDeleteError('');
    setDeletingCourseId(target.id);

    try {
      await deleteCourse(target.id);
      setCourses((currentCourses) => currentCourses.filter((currentCourse) => currentCourse.id !== target.id));
      if (editingCourse?.id === target.id) {
        handleCancelEdit();
      }
      setCourseToDelete(null);
      addToast(`Гурток «${target.name}» видалено з каталогу`, 'success');
    } catch (error) {
      const msg = `Не вдалося видалити курс «${target.name}»: ${error.message}`;
      setDeleteError(msg);
      addToast(msg, 'error');
    } finally {
      setDeletingCourseId(null);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError('');
    setIsSubmitting(true);

    try {
      const savedCourse = editingCourse
        ? await updateCourse(editingCourse.id, form)
        : await createCourse(form);
      setCourses((currentCourses) => (
        editingCourse
          ? currentCourses.map((course) => (course.id === savedCourse.id ? savedCourse : course))
          : [...currentCourses, savedCourse]
      ));
      setCoursesState('loaded');
      addToast(
        editingCourse
          ? `Гурток «${savedCourse.name}» оновлено`
          : `Гурток «${savedCourse.name}» додано до каталогу`,
        'success'
      );
      setEditingCourse(null);
      setForm({ name: '', description: '', schedule: '' });
      setAiAnnouncement(null);
      setAiError('');
    } catch (error) {
      setFormError(error.message);
      addToast(error.message, 'error');
    } finally {
      setIsSubmitting(false);
    }
  }

  const quickPresets = aiMode === 'agent' ? QUICK_AGENT_TASKS : QUICK_RAG_QUESTIONS;

  return (
    <main className="page-shell">
      <header className="page-header">
        <a className="brand" href="/" aria-label="CourseHub — головна">
          <span>Course<span className="brand__accent">Hub</span></span>
        </a>
        <span className="page-header__label">Каталог гуртків та студій</span>
      </header>

      <section className="catalog" aria-labelledby="catalog-title">
        <p className="eyebrow">Навчайся з цікавістю</p>
        <h1 id="catalog-title">Знайди свій наступний курс</h1>
        <p className="catalog__intro">
          Гуртки та студії, щоб відкривати нове, розвивати навички й зустрівати однодумців.
        </p>

        <section className="rag-panel assistant-card" aria-labelledby="rag-panel-title">
          <div className="assistant-card__top">
            <div>
              <span className="rag-badge rag-badge--clean">
                {aiMode === 'agent' ? <LayersIcon /> : <SearchIcon />}
                <span>{aiMode === 'agent' ? 'Координатор каталогу' : 'Пошук за змістом'}</span>
              </span>
              <h2 id="rag-panel-title">
                {aiMode === 'agent'
                  ? 'Знайти або додати гурток за описом'
                  : 'Запитайте про розклад і напрямки'}
              </h2>
            </div>

            <div className="mode-switch" role="tablist" aria-label="Режим помічника">
              <button
                type="button"
                role="tab"
                aria-selected={aiMode === 'rag'}
                className={`mode-switch__btn ${aiMode === 'rag' ? 'is-active' : ''}`}
                disabled={isAskingRag}
                onClick={() => handleSwitchAiMode('rag')}
              >
                Пошук (RAG)
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={aiMode === 'agent'}
                className={`mode-switch__btn ${aiMode === 'agent' ? 'is-active' : ''}`}
                disabled={isAskingRag}
                onClick={() => handleSwitchAiMode('agent')}
              >
                Координатор (AI-3)
              </button>
            </div>
          </div>

          <form className="rag-form" onSubmit={handleAskRag}>
            <input
              type="text"
              className="rag-form__input"
              aria-label="Запитання або завдання до помічника"
              placeholder={
                aiMode === 'agent'
                  ? 'Наприклад: Додай курс фотографії по суботах, якщо такого ще немає'
                  : 'Наприклад: Які гуртки є по суботах?'
              }
              value={ragQuestion}
              onChange={(event) => setRagQuestion(event.target.value)}
            />
            <button type="submit" className="rag-form__submit" disabled={isAskingRag}>
              {isAskingRag ? (
                <span className="thinking-inline">
                  <span className="thinking-spinner" aria-hidden="true" />
                  Думаю… {elapsedSeconds.toFixed(1)} с
                </span>
              ) : aiMode === 'agent' ? (
                'Виконати'
              ) : (
                'Знайти'
              )}
            </button>
          </form>

          {isAskingRag && (
            <div className="thinking-banner" role="status" aria-live="polite">
              <span className="thinking-pulse" aria-hidden="true" />
              <span>
                Помічник перевіряє каталог і готує відповідь…{' '}
                <strong>{elapsedSeconds.toFixed(1)} с</strong>
              </span>
            </div>
          )}

          <div className="rag-chips" role="group" aria-label="Приклади запитів">
            {quickPresets.map((sample) => (
              <button
                key={sample}
                type="button"
                className="rag-chip"
                disabled={isAskingRag}
                onClick={() => handleAskRag(null, sample)}
              >
                {sample}
              </button>
            ))}
          </div>

          {ragError && <p className="form-error" role="alert">{ragError}</p>}

          {ragResult && (
            <div className="rag-answer-card">
              <div className="rag-answer-card__head">
                <div className="rag-answer-card__title">
                  <span className="rag-answer-card__dot" aria-hidden="true" />
                  <span>{ragResult.mode === 'agent' ? 'Результат роботи' : 'Відповідь помічника'}</span>
                </div>
                {ragResult.durationSec && (
                  <span className="response-time-pill" title="Час обробки запиту">
                    <ClockIcon />
                    <span>{ragResult.durationSec} с</span>
                  </span>
                )}
              </div>

              <p className="rag-answer-card__text">{ragResult.answer}</p>

              {ragResult.mode === 'agent' && ragResult.actions.length > 0 && (
                <div className="rag-sources">
                  <p className="rag-sources__title">
                    Виконані кроки ({ragResult.actions.length})
                  </p>
                  <ul className="action-timeline">
                    {ragResult.actions.map((action, index) => {
                      const parsed = formatAgentAction(action);
                      return (
                        <li key={`${action}-${index}`} className={`action-step action-step--${parsed.tone}`}>
                          <span className="action-step__badge">{index + 1}</span>
                          <div className="action-step__body">
                            <span className="action-step__label">{parsed.label}</span>
                            <span className="action-step__detail">{parsed.detail}</span>
                            <code className="action-step__raw">{action}</code>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

              {ragResult.sources.length > 0 && (
                <div className="rag-sources">
                  <p className="rag-sources__title">
                    Знайдені курси ({ragResult.sources.length})
                  </p>
                  <ul className="rag-sources__list">
                    {ragResult.sources.map((src, index) => (
                      <li key={`${src.id}-${index}`} className="rag-source-item">
                        <div className="rag-source-item__meta">
                          <span className="rag-source-item__num">#{index + 1}</span>
                          <span className="rag-source-item__dist">схожість: {(1 - Number(src.distance)).toFixed(2)}</span>
                        </div>
                        <h4 className="rag-source-item__name">{src.name}</h4>
                        {src.schedule && (
                          <p className="rag-source-item__schedule">{src.schedule}</p>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </section>

        <section className="course-form" aria-labelledby="course-form-title">
          <h2 id="course-form-title">{editingCourse ? 'Редагувати гурток' : 'Додати гурток'}</h2>
          <form onSubmit={handleSubmit}>
            <label>
              Назва
              <input
                required
                maxLength={200}
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
              />
            </label>
            <label>
              Опис
              <textarea
                maxLength={500}
                value={form.description}
                onChange={(event) => setForm({ ...form, description: event.target.value })}
                rows={3}
              />
              <span className="field-hint">{form.description.length}/500 символів</span>
            </label>

            <div className="ai-panel">
              <div className="ai-panel__header">
                <button
                  type="button"
                  className="button-ai"
                  disabled={isGeneratingAi || isSubmitting}
                  onClick={handleGenerateAi}
                >
                  {isGeneratingAi ? 'Готуємо опис…' : 'Сформувати короткий анонс'}
                </button>
                {isGeneratingAi && (
                  <span className="ai-loading" role="status">
                    Пишемо привабливий текст (10–25 с)…
                  </span>
                )}
              </div>

              {aiError && <p className="form-error" role="alert">{aiError}</p>}

              {aiAnnouncement && (
                <div className="ai-result">
                  <p className="ai-result__title">Запропонований анонс (можна відредагувати):</p>
                  <label>
                    Заголовок
                    <input
                      value={aiAnnouncement.headline}
                      onChange={(event) =>
                        setAiAnnouncement({ ...aiAnnouncement, headline: event.target.value })
                      }
                    />
                  </label>
                  <label>
                    Короткий текст
                    <textarea
                      rows={3}
                      value={aiAnnouncement.announcement}
                      onChange={(event) =>
                        setAiAnnouncement({ ...aiAnnouncement, announcement: event.target.value })
                      }
                    />
                  </label>
                  <button
                    type="button"
                    className="button-secondary"
                    onClick={handleApplyAiToDescription}
                  >
                    Підставити в опис курсу
                  </button>
                </div>
              )}
            </div>

            <label>
              Розклад
              <input
                value={form.schedule}
                onChange={(event) => setForm({ ...form, schedule: event.target.value })}
                placeholder="Наприклад, щосуботи о 12:00"
              />
            </label>
            {formError && <p className="form-error" role="alert">{formError}</p>}
            <div className="course-form__actions">
              <button type="submit" disabled={isSubmitting || deletingCourseId !== null || coursesState === 'loading'}>
                {isSubmitting ? 'Зберігаємо…' : editingCourse ? 'Зберегти зміни' : 'Додати гурток'}
              </button>
              {editingCourse && (
                <button type="button" className="button-secondary" disabled={isSubmitting || deletingCourseId !== null} onClick={handleCancelEdit}>
                  Скасувати
                </button>
              )}
            </div>
          </form>
        </section>

        <section className="course-list" aria-labelledby="course-list-title">
          <h2 id="course-list-title">Усі гуртки ({courses.length})</h2>
          {deleteError && <p className="form-error" role="alert">{deleteError}</p>}
          {coursesState === 'loading' && <p>Завантажуємо каталог…</p>}
          {coursesState === 'error' && (
            <p className="form-error" role="alert">Не вдалося завантажити каталог. Спробуйте оновити сторінку.</p>
          )}
          {coursesState === 'loaded' && courses.length === 0 && <p>Поки що гуртків немає.</p>}
          {courses.length > 0 && (
            <ul className="course-list__items">
              {sortedCourses.map((course) => (
                <li className="catalog-card" key={course.id}>
                  <div className="catalog-card__icon" aria-hidden="true">✦</div>
                  <div>
                    <h3>{course.name}</h3>
                    {course.description && <p>{course.description}</p>}
                    {course.schedule && <p className="course-schedule">{course.schedule}</p>}
                  </div>
                  <button
                    type="button"
                    className="course-card__edit"
                    aria-label={`Редагувати: ${course.name}`}
                    disabled={isSubmitting || deletingCourseId !== null}
                    onClick={() => handleEdit(course)}
                  >
                    Редагувати
                  </button>
                  <button
                    type="button"
                    className="course-card__delete"
                    aria-label={`Видалити: ${course.name}`}
                    disabled={isSubmitting || deletingCourseId !== null}
                    onClick={() => setCourseToDelete(course)}
                  >
                    {deletingCourseId === course.id ? 'Видаляємо…' : 'Видалити'}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="connection">
          <span className="connection__label">Зв’язок із CourseHub API</span>
          <HealthStatus state={health.state} message={health.message} />
        </div>
      </section>

      {courseToDelete && (
        <div className="modal-overlay" role="dialog" aria-modal="true" onClick={() => !deletingCourseId && setCourseToDelete(null)}>
          <div className="modal-box" onClick={(event) => event.stopPropagation()}>
            <h3>Підтвердження видалення</h3>
            <p>
              Ви дійсно хочете видалити гурток <strong>«{courseToDelete.name}»</strong>? Запис також
              буде видалено з пошукового індексу.
            </p>
            <div className="modal-box__actions">
              <button
                type="button"
                className="button-secondary"
                disabled={deletingCourseId !== null}
                onClick={() => setCourseToDelete(null)}
              >
                Скасувати
              </button>
              <button
                type="button"
                className="course-card__delete"
                disabled={deletingCourseId !== null}
                onClick={confirmDeleteCourse}
              >
                {deletingCourseId ? 'Видаляємо…' : 'Так, видалити'}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="toast-container" aria-live="polite">
        {toasts.map((toast) => (
          <div key={toast.id} className={`toast toast--${toast.type}`}>
            {toast.message}
          </div>
        ))}
      </div>

      <footer className="page-footer">Відкривай можливості разом із CourseHub</footer>
    </main>
  );
}