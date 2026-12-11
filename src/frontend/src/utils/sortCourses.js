const courseNameCollator = new Intl.Collator('uk-UA', { sensitivity: 'base' });

export function sortCoursesByName(courses) {
  return [...courses].sort((firstCourse, secondCourse) => (
    courseNameCollator.compare(firstCourse.name, secondCourse.name)
  ));
}
