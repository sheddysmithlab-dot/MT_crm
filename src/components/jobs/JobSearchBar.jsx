import { useState } from 'react';
import { Search, X } from 'lucide-react';
import Button from '@/components/ui/Button';

const JobSearchBar = ({ onSearch, onReset }) => {
  const [filters, setFilters] = useState({
    vehicleNo: '',
    partyName: '',
    dateFrom: '',
    dateTo: '',
  });
  const [showMore, setShowMore] = useState(false);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFilters({ ...filters, [name]: value });
  };

  const handleSearch = () => {
    onSearch(filters);
  };

  const handleReset = () => {
    const resetFilters = {
      vehicleNo: '',
      partyName: '',
      dateFrom: '',
      dateTo: '',
    };
    setFilters(resetFilters);
    onReset();
  };

  const inputClass =
    'w-full px-3 py-3 sm:py-2 text-base sm:text-sm border border-gray-300 dark:border-gray-600 rounded-xl sm:rounded-lg focus:ring-2 focus:ring-brand-red focus:border-transparent dark:bg-gray-700 dark:text-white min-h-[48px] sm:min-h-0';

  return (
    <div className="bg-gray-50 dark:bg-gray-800 p-3 sm:p-4 rounded-2xl sm:rounded-lg border border-gray-200 dark:border-gray-700 mb-4">
      {/* Mobile: vehicle-first quick search */}
      <div className="md:hidden space-y-2">
        <label className="block text-[10px] font-bold uppercase tracking-wider text-gray-500">
          Quick find — Vehicle
        </label>
        <div className="flex gap-2">
          <input
            type="text"
            name="vehicleNo"
            value={filters.vehicleNo}
            onChange={handleChange}
            onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
            placeholder="PB10 AB 1234"
            autoCapitalize="characters"
            className={`${inputClass} flex-1 font-semibold tracking-wide`}
          />
          <button
            type="button"
            onClick={handleSearch}
            className="shrink-0 min-h-[48px] min-w-[48px] rounded-xl bg-brand-red text-white flex items-center justify-center touch-manipulation active:scale-95"
            aria-label="Search"
          >
            <Search className="h-5 w-5" />
          </button>
        </div>
        <button
          type="button"
          onClick={() => setShowMore((v) => !v)}
          className="text-xs font-semibold text-brand-blue dark:text-blue-300"
        >
          {showMore ? 'Hide filters' : 'More filters'}
        </button>
        {showMore && (
          <div className="grid grid-cols-1 gap-2 pt-1">
            <input
              type="text"
              name="partyName"
              value={filters.partyName}
              onChange={handleChange}
              placeholder="Party name"
              className={inputClass}
            />
            <div className="grid grid-cols-2 gap-2">
              <input type="date" name="dateFrom" value={filters.dateFrom} onChange={handleChange} className={inputClass} />
              <input type="date" name="dateTo" value={filters.dateTo} onChange={handleChange} className={inputClass} />
            </div>
            <button
              type="button"
              onClick={handleReset}
              className="min-h-[44px] rounded-xl border border-gray-300 dark:border-gray-600 text-sm font-medium text-gray-600 dark:text-gray-300"
            >
              Reset
            </button>
          </div>
        )}
      </div>

      {/* Desktop grid */}
      <div className="hidden md:block">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
              Vehicle Number
            </label>
            <input
              type="text"
              name="vehicleNo"
              value={filters.vehicleNo}
              onChange={handleChange}
              placeholder="Search by vehicle no"
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
              Party Name
            </label>
            <input
              type="text"
              name="partyName"
              value={filters.partyName}
              onChange={handleChange}
              placeholder="Search by party name"
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
              Date From
            </label>
            <input type="date" name="dateFrom" value={filters.dateFrom} onChange={handleChange} className={inputClass} />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
              Date To
            </label>
            <input type="date" name="dateTo" value={filters.dateTo} onChange={handleChange} className={inputClass} />
          </div>
        </div>
        <div className="flex gap-2 mt-3">
          <Button onClick={handleSearch} size="sm">
            <Search className="h-4 w-4 mr-2" />
            Search
          </Button>
          <Button onClick={handleReset} variant="secondary" size="sm">
            <X className="h-4 w-4 mr-2" />
            Reset
          </Button>
        </div>
      </div>
    </div>
  );
};

export default JobSearchBar;
