import test from 'node:test';
import assert from 'node:assert/strict';

import { validateCourseInput } from '../src/backend/validation/courseInput.js';
import { sortCoursesByName } from '../src/frontend/src/utils/sortCourses.js';

test('validateCourseInput_ValidData_ReturnsCourseInput', () => {
  // Arrange
  const body = {
    name: '  Програмування  ',
    description: 'Основи JavaScript',
    schedule: 'Щосереди о 18:00',
  };

  // Act
  const result = validateCourseInput(body);

  // Assert
  assert.notEqual(result.courseInput, null);
  assert.equal(result.errorMessage, null);
});

test('validateCourseInput_Description500Chars_ReturnsCourseInput', () => {
  // Arrange
  const body = {
    name: 'Мистецтво',
    description: 'а'.repeat(500),
  };

  // Act
  const result = validateCourseInput(body);

  // Assert
  assert.notEqual(result.courseInput, null);
  assert.equal(result.errorMessage, null);
});

test('validateCourseInput_EmptyOrWhitespaceName_ReturnsError', () => {
  // Arrange
  const bodies = [
    { name: '', description: 'Опис' },
    { name: '   ', description: 'Опис' },
  ];

  // Act
  const results = bodies.map((body) => validateCourseInput(body));

  // Assert
  for (const result of results) {
    assert.equal(result.courseInput, null);
    assert.ok(result.errorMessage.length > 0);
  }
});

test('validateCourseInput_Description501Chars_ReturnsError', () => {
  // Arrange
  const body = {
    name: 'Математика',
    description: 'а'.repeat(501),
  };

  // Act
  const result = validateCourseInput(body);

  // Assert
  assert.equal(result.courseInput, null);
  assert.ok(result.errorMessage.length > 0);
});

test('sortCoursesByName_ThreeCourses_SortsByUkrainianAlphabet', () => {
  // Arrange
  const courses = [
    { id: 1, name: 'Робототехніка' },
    { id: 2, name: 'Англійська мова' },
    { id: 3, name: 'Математика' },
  ];

  // Act
  const sortedCourses = sortCoursesByName(courses);

  // Assert
  assert.deepEqual(
    sortedCourses.map((course) => course.name),
    ['Англійська мова', 'Математика', 'Робототехніка'],
  );
});
