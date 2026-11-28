import AsyncStorage from '@react-native-async-storage/async-storage';

export const DEFAULT_COURSE_DEPARTMENTS = {};

export async function getCourseDepartmentsMapAsync() {
  let map = { ...DEFAULT_COURSE_DEPARTMENTS };
  try {
    const json = await AsyncStorage.getItem('myide_course_departments');
    if (json) {
      const parsed = JSON.parse(json);
      map = { ...map, ...parsed };
    }
  } catch (e) {}
  return map;
}

export async function setCourseDepartmentAsync(courseId, departments) {
  try {
    const currentMap = await getCourseDepartmentsMapAsync();
    currentMap[courseId] = departments;
    await AsyncStorage.setItem('myide_course_departments', JSON.stringify(currentMap));
  } catch (e) {}
}
