export const DEPARTMENT_PRIMARY_ORDER = {
  'Artificial Intelligence': 1,
  'Cyber Security': 2,
  'Software Development': 3
};

export function parseCourseDepartments(course) {
  if (!course) return { cleanDescription: '', departments: [], sortOrder: 999 };

  const desc = course.description || '';
  const deptMatch = desc.match(/\[depts:(.*?)\]/);
  const orderMatch = desc.match(/\[sortOrder:(\d+)\]/);
  
  let deptsFromTag = [];
  let cleanDescription = desc
    .replace(/\[depts:.*?\]/gs, '')
    .replace(/\[lockSettings:.*?\]/gs, '')
    .replace(/\[sortOrder:.*?\]/gs, '')
    .trim();

  if (deptMatch && deptMatch[1]) {
    deptsFromTag = deptMatch[1].split(',').map(d => d.trim()).filter(Boolean);
  }

  let sortOrder = course.sort_order ? parseInt(course.sort_order, 10) : 999;
  if (orderMatch && orderMatch[1]) {
    sortOrder = parseInt(orderMatch[1], 10);
  }

  const finalDepts = (Array.isArray(course.departments) && course.departments.length > 0)
    ? course.departments
    : deptsFromTag;

  return { cleanDescription, departments: finalDepts, sortOrder };
}

export function encodeCourseDescription(descriptionText, departmentsArray, sortOrder = null) {
  let clean = (descriptionText || '')
    .replace(/\[depts:.*?\]/gs, '')
    .replace(/\[lockSettings:.*?\]/gs, '')
    .replace(/\[sortOrder:.*?\]/gs, '')
    .trim();

  let tags = [];
  if (departmentsArray && Array.isArray(departmentsArray) && departmentsArray.length > 0) {
    tags.push(`[depts:${departmentsArray.join(',')}]`);
  }
  if (sortOrder !== null && sortOrder !== undefined) {
    tags.push(`[sortOrder:${sortOrder}]`);
  }

  if (tags.length === 0) return clean;
  return clean ? `${clean}\n\n${tags.join(' ')}` : tags.join(' ');
}

export function getSortedCourses(coursesList) {
  if (!Array.isArray(coursesList)) return [];

  return [...coursesList].sort((a, b) => {
    const parsedA = parseCourseDepartments(a);
    const parsedB = parseCourseDepartments(b);

    const deptA = parsedA.departments[0] || 'Z';
    const deptB = parsedB.departments[0] || 'Z';

    const orderA = DEPARTMENT_PRIMARY_ORDER[deptA] || 99;
    const orderB = DEPARTMENT_PRIMARY_ORDER[deptB] || 99;

    if (orderA !== orderB) {
      return orderA - orderB;
    }

    const rankA = parsedA.sortOrder;
    const rankB = parsedB.sortOrder;

    if (rankA !== rankB) {
      return rankA - rankB;
    }

    return new Date(a.created_at || 0) - new Date(b.created_at || 0);
  });
}
