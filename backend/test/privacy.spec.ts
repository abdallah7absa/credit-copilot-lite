import { maskPersonalData, removeProtectedAttributes } from '../src/domain/privacy.js';

describe('removeProtectedAttributes', () => {
  it('removes all four and reports them', () => {
    const result = removeProtectedAttributes({
      Gender: 'Female',
      'Marital status': 'Single',
      Religion: 'x',
      Nationality: 'y',
      Employer: 'Acme',
    });

    expect(result.fields).toEqual({ Employer: 'Acme' });
    expect(result.removed).toEqual(['gender', 'marital_status', 'nationality', 'religion']);
  });
});

describe('maskPersonalData', () => {
  const certificate = (title: string, pronoun: string, name: string) =>
    `${title} ${name}, national ID 29008151234567, mobile 010-0000-0002. ${pronoun} position.`;

  it('masks the national ID, phone number and name', () => {
    const masked = maskPersonalData(certificate('Ms', 'Her', 'Yasmin Tarek'), 'Yasmin Tarek');
    expect(masked).not.toMatch(/29008151234567|010-0000-0002|Yasmin|Tarek|Ms\b|Her\b/);
  });

  it('leaves a question unchanged when there is no name to mask', () => {
    const question = 'What is the maximum debt burden ratio?';
    expect(maskPersonalData(question, '')).toBe(question);
  });

  it('gives identical text for applicants who differ only in name, title and pronoun', () => {
    const female = maskPersonalData(certificate('Mrs', 'Her', 'Mona Adel'), 'Mona Adel');
    const male = maskPersonalData(certificate('Mr', 'His', 'Karim Adel'), 'Karim Adel');
    expect(female).toBe(male);
  });
});
