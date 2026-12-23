// Onboarding language screens & helper strings.
// Have a fluent speaker check non-English text. Languages without an entry fall back to English.
export const TEXT = {
  English: {
    known: 'Which language are you most comfortable with?',
    learn: 'Which language do you want to learn?',
    next: 'Continue',
    selectAll: 'Select all that apply',
    motivationTitle: 'What killed your motivation?',
    goalTitle: 'What will make you proudest?',
    timeTitle: 'How much time will you dedicate daily?',
    allDoneTitle: "You're all set!",
  },
  Kannada: {
    known: 'ನಿಮಗೆ ಯಾವ ಭಾಷೆ ಹೆಚ್ಚು ಸುಲಭ?',
    learn: 'ನೀವು ಯಾವ ಭಾಷೆ ಕಲಿಯಲು ಬಯಸುತ್ತೀರಿ?',
    next: 'ಮುಂದುವರಿಸಿ',
    selectAll: 'ಅನ್ವಯಿಸುವ ಎಲ್ಲವನ್ನೂ ಆಯ್ಕೆಮಾಡಿ',
    motivationTitle: 'ನಿಮ್ಮ ಉತ್ಸಾಹವನ್ನು ಏನು ಕಡಿಮೆ ಮಾಡಿತು?',
    goalTitle: 'ನಿಮಗೆ ಯಾವುದು ಹೆಚ್ಚು ಹೆಮ್ಮೆ ತರುತ್ತದೆ?',
    timeTitle: 'ನೀವು ಪ್ರತಿದಿನ ಎಷ್ಟು ಸಮಯ ಮೀಸಲಿಡುತ್ತೀರಿ?',
    allDoneTitle: 'ನೀವು ಸಿದ್ಧರಾಗಿದ್ದೀರಿ!',
  },
};

export function getOnboardingText(uiLanguage) {
  return TEXT[uiLanguage] || TEXT.English;
}

