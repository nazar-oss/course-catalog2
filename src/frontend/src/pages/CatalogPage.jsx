import { useEffect, useState } from 'react';
import HealthStatus from '../components/HealthStatus.jsx';
import { createCourse, deleteCourse, getCourses, updateCourse } from '../services/courseService.js';
import { getApiHealth } from '../services/healthService.js';

const courseNameCollator = new Intl.Collator('uk-UA', { sensitivity: 'base' });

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
  const sortedCourses = [...courses].sort((firstCourse, secondCourse) => (
    courseNameCollator.compare(firstCourse.name, secondCourse.name)
  ));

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

  function handleEdit(course) {
    setEditingCourse(course);
    setForm({
      name: course.name,
      description: course.description || '',
      schedule: course.schedule || '',
    });
    setFormError('');
  }

  function handleCancelEdit() {
    setEditingCourse(null);
    setForm({ name: '', description: '', schedule: '' });
    setFormError('');
  }

  async function handleDelete(course) {
    if (!window.confirm(`Видалити курс «${course.name}»?`)) {
      return;
    }

    setDeleteError('');
    setDeletingCourseId(course.id);

    try {
      await deleteCourse(course.id);
      setCourses((currentCourses) => currentCourses.filter((currentCourse) => currentCourse.id !== course.id));
      if (editingCourse?.id === course.id) {
        handleCancelEdit();
      }
    } catch (error) {
      setDeleteError(`Не вдалося видалити курс «${course.name}»: ${error.message}`);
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
      setEditingCourse(null);
      setForm({ name: '', description: '', schedule: '' });
    } catch (error) {
      setFormError(error.message);
    } finally {
      setIsSubmitting(false);
    }
  }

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
          <h2 id="course-list-title">Усі гуртки</h2>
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
                    onClick={() => handleDelete(course)}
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

      <footer className="page-footer">Відкривай можливості разом із CourseHub</footer>
    </main>
  );
}
