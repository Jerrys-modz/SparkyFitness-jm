import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  addPen,
  addTitrationStep,
  changePen,
  changeTitrationStep,
  removePen,
  removeTitrationStep,
  type PenBody,
} from '../offline/medicationSetup';
import { useKeptOnPhone } from '../offline/savedOnPhoneToast';
import {
  addInjection,
  changeInjection,
  readInjections,
  readPens,
  readSerumCurve,
  readSiteSuggestion,
  readTitration,
  removeInjection,
} from '../offline/medicationOffline';
import {
  glp1PensQueryKey,
  glp1InjectionsQueryKey,
  glp1TitrationQueryKey,
  glp1SerumCurveQueryKey,
  glp1SiteSuggestionQueryKey,
} from './queryKeys';
import { invalidateMedicationEntryCaches } from './invalidateMedicationEntryCaches';
import { useRefetchOnFocus } from './useRefetchOnFocus';
import type {
  LogInjectionInput,
  UpdateInjectionInput,
  TitrationStep,
  UpdateTitrationStepInput,
} from '@workspace/shared';

export function useMedicationPens(medicationId: string) {
  const query = useQuery({
    queryKey: glp1PensQueryKey(medicationId),
    queryFn: () => readPens(medicationId),
    enabled: !!medicationId,
  });
  useRefetchOnFocus(query.refetch, !!medicationId);
  return query;
}

export function useInjections(medicationId: string) {
  const query = useQuery({
    queryKey: glp1InjectionsQueryKey(medicationId),
    queryFn: () => readInjections(medicationId),
    enabled: !!medicationId,
  });
  useRefetchOnFocus(query.refetch, !!medicationId);
  return query;
}

export function useTitrationSteps(medicationId: string) {
  const query = useQuery({
    queryKey: glp1TitrationQueryKey(medicationId),
    queryFn: () => readTitration(medicationId),
    enabled: !!medicationId,
  });
  useRefetchOnFocus(query.refetch, !!medicationId);
  return query;
}

export function useSerumCurve(medicationId: string) {
  return useQuery({
    queryKey: glp1SerumCurveQueryKey(medicationId),
    queryFn: () => readSerumCurve(medicationId),
    enabled: !!medicationId,
  });
}

export function useSiteSuggestion(medicationId: string) {
  return useQuery({
    queryKey: glp1SiteSuggestionQueryKey(medicationId),
    queryFn: () => readSiteSuggestion(medicationId),
    enabled: !!medicationId,
  });
}

export function useLogInjection() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ name, ...body }: LogInjectionInput & { name?: string }) =>
      addInjection(body, name),
    onSuccess: () => invalidateMedicationEntryCaches(queryClient),
  });
}

export function useUpdateInjection() {
  const queryClient = useQueryClient();
  const kept = useKeptOnPhone();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateInjectionInput }) =>
      changeInjection(id, body),
    onMutate: kept.onMutate,
    onSuccess: (_data, _variables, context) => {
      kept.onSuccess(context);
      invalidateMedicationEntryCaches(queryClient);
    },
  });
}

export function useDeleteInjection() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => removeInjection(id),
    // Deleting credits the dose back to its pen, so the pens refresh as well;
    // they sit under the medications root with everything else.
    onSuccess: () => invalidateMedicationEntryCaches(queryClient),
  });
}

export function useCreatePen() {
  const queryClient = useQueryClient();
  const kept = useKeptOnPhone();
  return useMutation({
    mutationFn: ({
      medicationId,
      body,
    }: {
      medicationId: string;
      body: PenBody;
    }) => addPen(medicationId, body),
    onMutate: kept.onMutate,
    onSuccess: (_data, _variables, context) => {
      kept.onSuccess(context);
      invalidateMedicationEntryCaches(queryClient);
    },
  });
}

export function useUpdatePen() {
  const queryClient = useQueryClient();
  const kept = useKeptOnPhone();
  return useMutation({
    mutationFn: ({
      id,
      medicationId,
      body,
    }: {
      id: string;
      medicationId: string;
      body: PenBody;
    }) => changePen(id, medicationId, body),
    onMutate: kept.onMutate,
    onSuccess: (_data, _variables, context) => {
      kept.onSuccess(context);
      invalidateMedicationEntryCaches(queryClient);
    },
  });
}

export function useDeletePen() {
  const queryClient = useQueryClient();
  const kept = useKeptOnPhone();
  return useMutation({
    mutationFn: ({ id, medicationId }: { id: string; medicationId: string }) =>
      removePen(id, medicationId),
    onMutate: kept.onMutate,
    onSuccess: (_data, _variables, context) => {
      kept.onSuccess(context);
      invalidateMedicationEntryCaches(queryClient);
    },
  });
}

export function useCreateTitrationStep() {
  const queryClient = useQueryClient();
  const kept = useKeptOnPhone();
  return useMutation({
    mutationFn: ({
      medicationId,
      body,
    }: {
      medicationId: string;
      body: UpdateTitrationStepInput & { dose_mg: number };
    }) => addTitrationStep(medicationId, body),
    onMutate: kept.onMutate,
    onSuccess: (_data, _variables, context) => {
      kept.onSuccess(context);
      invalidateMedicationEntryCaches(queryClient);
    },
  });
}

export function useUpdateTitrationStep() {
  const queryClient = useQueryClient();
  const kept = useKeptOnPhone();
  return useMutation({
    mutationFn: ({
      id,
      medicationId,
      body,
    }: {
      id: string;
      medicationId: string;
      body: UpdateTitrationStepInput;
    }) => changeTitrationStep(id, medicationId, body),
    onMutate: kept.onMutate,
    onSuccess: (_data, _variables, context) => {
      kept.onSuccess(context);
      invalidateMedicationEntryCaches(queryClient);
    },
  });
}

export function useDeleteTitrationStep() {
  const queryClient = useQueryClient();
  const kept = useKeptOnPhone();
  return useMutation({
    mutationFn: (step: Pick<TitrationStep, 'id' | 'medication_id'>) =>
      removeTitrationStep(step.id, step.medication_id),
    onMutate: kept.onMutate,
    onSuccess: (_data, _variables, context) => {
      kept.onSuccess(context);
      invalidateMedicationEntryCaches(queryClient);
    },
  });
}
