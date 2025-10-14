const BASE_URL = 'https://assessment.ksensetech.com/api';
const API_KEY = 'ak_705be365c1674f891b3fc5112353b8989979742eb7cc4bbf';

export type Patient = {
  patient_id: string;
  name: string;
  age: number;
  gender: string;
  blood_pressure: string;
  temperature: number;
  visit_date: string;
  diagnosis: string;
  medications: string;
};

export type Pagination = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNext: boolean;
  hasPrevious: boolean;
};

export type Metadata = {
  timestamp: string;
  version: string;
  requestId: string;
};

export type PatientApiResponse = {
  data: Patient[];
  pagination: Pagination;
  metadata: Metadata;
};

export type RiskScore = {
  patient_id: string;
  bloodPressureScore: number;
  temperatureScore: number;
  ageScore: number;
  totalScore: number;
  hasDataQualityIssues: boolean;
  dataQualityIssues: string[];
};

export type AlertLists = {
  high_risk_patients: string[];
  fever_patients: string[];
  data_quality_issues: string[];
};

function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export type SubmissionResponse = {
  success: boolean;
  message: string;
  submittedAt?: string;
};

export async function submitAssessment(alertLists: AlertLists): Promise<SubmissionResponse> {
  try {
    console.log('Submitting assessment results...');
    
    const response = await fetch(`${BASE_URL}/submit-assessment`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': API_KEY,
      },
      body: JSON.stringify(alertLists),
    });

    if (!response.ok) {
      throw new Error(`Submission failed: ${response.status} ${response.statusText}`);
    }

    const result = await response.json() as SubmissionResponse;
    console.log('Submission successful:', result);
    return result;
  } catch (error) {
    console.error('Error submitting assessment:', error);
    throw error;
  }
}
export async function fetchPatients(page: number = 1, limit: number = 5): Promise<PatientApiResponse> {
  const maxRetries = 5;
  const baseDelay = 1000; // 1 second base delay
  
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      const url = `${BASE_URL}/patients?page=${page}&limit=${limit}`;
      
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'x-api-key': API_KEY,
          'Content-Type': 'application/json',
        },
      });

      if (response.status === 429) {
        const retryAfter = response.headers.get('Retry-After');
        const waitTime = retryAfter ? parseInt(retryAfter) * 1000 : baseDelay * Math.pow(2, attempt);
        console.log(`Rate limited. Waiting ${waitTime}ms before retry ${attempt + 1}/${maxRetries}...`);
        await delay(waitTime);
        continue;
      }

      if (response.status === 500 || response.status === 503) {
        const waitTime = baseDelay * Math.pow(2, attempt);
        console.log(`Server error ${response.status}. Retrying in ${waitTime}ms (${attempt + 1}/${maxRetries})...`);
        await delay(waitTime);
        continue;
      }

      if (!response.ok) {
        throw new Error(`API Error: ${response.status} ${response.statusText}`);
      }

      const data = await response.json() as PatientApiResponse;
      
      if (!data.data || !Array.isArray(data.data)) {
        console.warn('Unexpected response structure, attempting to normalize...');
        if (Array.isArray(data)) {
          return {
            data: data as Patient[],
            pagination: { page: 1, limit: data.length, total: data.length, totalPages: 1, hasNext: false, hasPrevious: false },
            metadata: { timestamp: new Date().toISOString(), version: 'v1.0', requestId: 'unknown' }
          };
        }
      }
      
      return data;
    } catch (error) {
      if (attempt === maxRetries - 1) {
        console.error('Max retries reached. Error fetching patients:', error);
        throw error;
      }
      const waitTime = baseDelay * Math.pow(2, attempt);
      console.log(`Error occurred. Retrying in ${waitTime}ms (${attempt + 1}/${maxRetries})...`);
      await delay(waitTime);
    }
  }
  
  throw new Error('Failed to fetch patients after all retries');
}

export async function fetchAllPatients(): Promise<Patient[]> {
  const allPatients: Patient[] = [];
  let currentPage = 1;
  let hasMorePages = true;
  const delayBetweenRequests = 500;
  const limitPerPage = 10;
  
  console.log('Starting to fetch all patients with pagination...\n');
  
  while (hasMorePages) {
    try {
      console.log(`Fetching page ${currentPage}...`);
      const response = await fetchPatients(currentPage, limitPerPage);
      
      const validPatients = (response.data || []).filter(patient => {
        if (!patient || !patient.patient_id) {
          console.warn(`Skipping invalid patient data on page ${currentPage}`);
          return false;
        }
        return true;
      });
      
      allPatients.push(...validPatients);
      console.log(`Page ${currentPage}: Retrieved ${validPatients.length} patients (Total: ${allPatients.length})`);
      
      if (response.pagination) {
        hasMorePages = response.pagination.hasNext || currentPage < response.pagination.totalPages;
      } else {
        hasMorePages = validPatients.length >= limitPerPage && response.data && response.data.length >= limitPerPage;
      }
      
      if (currentPage >= 20) {
        console.log('Reached maximum page limit (20). Stopping pagination.');
        hasMorePages = false;
      }
      
      if (hasMorePages) {
        currentPage++;
        await delay(delayBetweenRequests);
      }
    } catch (error) {
      console.error(`Failed to fetch page ${currentPage}:`, error);
      break;
    }
  }
  
  console.log(`\nTotal patients fetched: ${allPatients.length}\n`);
  return allPatients;
}

export async function fetchPatientById(patientId: string): Promise<Patient> {
  try {
    const response = await fetch(`${BASE_URL}/patients/${patientId}`, {
      method: 'GET',
      headers: {
        'x-api-key': API_KEY,
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) {
      throw new Error(`API Error: ${response.status} ${response.statusText}`);
    }

    const data1 = await response.json() as Patient;
    return data1;
  } catch (error) {
    console.error(`Error fetching patient ${patientId}:`, error);
    throw error;
  }
}

function calculateBloodPressureScore(bloodPressure: string | null | undefined): { score: number; hasIssue: boolean; issue?: string } {
  if (!bloodPressure || bloodPressure.trim() === '') {
    return { score: 0, hasIssue: true, issue: 'Blood pressure is missing or empty' };
  }

  const bpParts = bloodPressure.split('/');
  if (bpParts.length !== 2) {
    return { score: 0, hasIssue: true, issue: 'Blood pressure format is invalid' };
  }

  const systolicStr = bpParts[0].trim();
  const diastolicStr = bpParts[1].trim();

  if (!systolicStr || !diastolicStr) {
    return { score: 0, hasIssue: true, issue: 'Blood pressure has missing systolic or diastolic value' };
  }

  const systolic = parseFloat(systolicStr);
  const diastolic = parseFloat(diastolicStr);

  if (isNaN(systolic) || isNaN(diastolic)) {
    return { score: 0, hasIssue: true, issue: 'Blood pressure contains non-numeric values' };
  }

  let score = 0; 

  if (systolic >= 140 || diastolic >= 90) {
    score = 3;
  } else if (systolic >= 130 || diastolic >= 80) {
    score = 2;
  } else if (systolic >= 120 && systolic <= 129 && diastolic < 80) {
    score = 1;
  } else if (systolic < 120 && diastolic < 80) {
    score = 0;
  }

  return { score, hasIssue: false };
}

function calculateTemperatureScore(temperature: number | null | undefined): { score: number; hasIssue: boolean; issue?: string } {
  if (temperature === null || temperature === undefined || temperature === 0) {
    return { score: 0, hasIssue: true, issue: 'Temperature is missing' };
  }

  if (typeof temperature !== 'number' || isNaN(temperature)) {
    return { score: 0, hasIssue: true, issue: 'Temperature is non-numeric' };
  }

  if (temperature >= 101.0) {
    return { score: 2, hasIssue: false };
  } else if (temperature > 99.5 && temperature < 101.0) {
    return { score: 1, hasIssue: false };
  } else {
    return { score: 0, hasIssue: false };
  }
}

function calculateAgeScore(age: number | null | undefined): { score: number; hasIssue: boolean; issue?: string } {
  if (age === null || age === undefined) {
    return { score: 0, hasIssue: true, issue: 'Age is missing' };
  }

  if (typeof age !== 'number' || isNaN(age)) {
    return { score: 0, hasIssue: true, issue: 'Age is non-numeric' };
  }

  if (age > 65) {
    return { score: 2, hasIssue: false };
  } else if (age >= 40 && age <= 65) {
    return { score: 1, hasIssue: false };
  } else {
    return { score: 0, hasIssue: false };
  }
}


export function calculatePatientRisk(patient: Patient): RiskScore {
  const bpResult = calculateBloodPressureScore(patient.blood_pressure);
  const tempResult = calculateTemperatureScore(patient.temperature);
  const ageResult = calculateAgeScore(patient.age);

  const dataQualityIssues: string[] = [];
  if (bpResult.hasIssue && bpResult.issue) {
    dataQualityIssues.push(bpResult.issue);
  }
  if (tempResult.hasIssue && tempResult.issue) {
    dataQualityIssues.push(tempResult.issue);
  }
  if (ageResult.hasIssue && ageResult.issue) {
    dataQualityIssues.push(ageResult.issue);
  }

  return {
    patient_id: patient.patient_id,
    bloodPressureScore: bpResult.score,
    temperatureScore: tempResult.score,
    ageScore: ageResult.score,
    totalScore: bpResult.score + tempResult.score + ageResult.score,
    hasDataQualityIssues: dataQualityIssues.length > 0,
    dataQualityIssues,
  };
}


export function generateAlertLists(patients: Patient[]): AlertLists {
  const highRiskPatients: string[] = [];
  const feverPatients: string[] = [];
  const dataQualityIssues: string[] = [];

  patients.forEach((patient, index) => {
    console.log(index);
    console.log(patient);
    const riskScore = calculatePatientRisk(patient);
    console.log(riskScore);
    console.log("---------------------------");
    // High-Risk Patients: total risk score ≥ 4
    if (riskScore.totalScore >= 4) {
      highRiskPatients.push(patient.patient_id);
    }

    // Fever Patients: temperature ≥ 99.6°F
    if (patient.temperature && patient.temperature >= 99.6) {
      feverPatients.push(patient.patient_id);
    }

    // Data Quality Issues: patients with invalid/missing data
    if (riskScore.hasDataQualityIssues) {
      dataQualityIssues.push(patient.patient_id);
    }
  });

  return {
    high_risk_patients: highRiskPatients,
    fever_patients: feverPatients,
    data_quality_issues: dataQualityIssues,
  };
}


export function calculateAllPatientRisks(patients: Patient[]): RiskScore[] {
  return patients.map((patient) => calculatePatientRisk(patient));
}
