async function getResponseData(response) {
  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || 'Не вдалося виконати запит.');
  }

  return data;
}

export async function getCourses(signal) {
  const response = await fetch('/api/courses', { signal });
  return getResponseData(response);
}

export async function createCourse(course) {
  const response = await fetch('/api/courses', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(course),
  });

  return getResponseData(response);
}

export async function updateCourse(id, course) {
  const response = await fetch(`/api/courses/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(course),
  });

  return getResponseData(response);
}
