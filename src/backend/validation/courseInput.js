export function validateCourseInput(body) {
  const { name, description = '', schedule = '' } = body ?? {};
  if (typeof name !== 'string' || name.trim().length === 0) {
    return { courseInput: null, errorMessage: 'Вкажіть назву курсу.' };
  }

  if (typeof description !== 'string' || description.length > 500) {
    return { courseInput: null, errorMessage: 'Опис має містити не більше 500 символів.' };
  }

  if (typeof schedule !== 'string') {
    return { courseInput: null, errorMessage: 'Вкажіть коректний розклад.' };
  }

  return {
    courseInput: {
      name: name.trim(),
      description,
      schedule: schedule.trim(),
    },
    errorMessage: null,
  };
}
