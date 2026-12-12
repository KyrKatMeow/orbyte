export function onboardingAnswers(onboarding, selectedIDs) {
  const selected = new Set(selectedIDs);
  const answers = {};
  for (const question of onboarding.questions || []) {
    const choices = (question.options || []).filter(option => selected.has(option.id)).map(option => option.id);
    if (question.required && choices.length === 0) throw new Error('Answer all required onboarding questions.');
    answers[question.id] = choices;
  }
  return answers;
}
